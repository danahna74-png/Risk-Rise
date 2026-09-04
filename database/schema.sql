-- ============================================================================
--  Risk & Rise — complete database schema
--  Generated from backend/migrations/*.sql. Apply with:
--     createdb riskandrise
--     psql -d riskandrise -f database/schema.sql
--     (then: cd backend && npm run seed)
-- ============================================================================

-- ---------- 001_init.sql ----------
-- ============================================================================
--  Risk & Rise — 001_init.sql
--  Core schema: users, profiles, assessment, assets, market, portfolio,
--  transactions, learning, gamification, teams.
--  Educational investment SIMULATION. All balances are virtual.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- users -----
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(120)  NOT NULL,
  email         VARCHAR(255)  NOT NULL,
  password_hash VARCHAR(255)  NOT NULL,
  is_demo       BOOLEAN       NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_email_format CHECK (position('@' IN email) > 1)
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users (lower(email));

-- ------------------------------------------------------- user profiles -----
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id               INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  risk_level            VARCHAR(20),                        -- conservative | moderate | aggressive
  investment_experience VARCHAR(20)  NOT NULL DEFAULT 'beginner',
  financial_goal        VARCHAR(40)  NOT NULL DEFAULT 'learn_investing',
  preferred_language    VARCHAR(5)   NOT NULL DEFAULT 'en',
  xp                    INTEGER      NOT NULL DEFAULT 0  CHECK (xp >= 0),
  coins                 INTEGER      NOT NULL DEFAULT 0  CHECK (coins >= 0),
  streak                INTEGER      NOT NULL DEFAULT 0  CHECK (streak >= 0),
  streak_last_day       DATE,
  virtual_balance       NUMERIC(16,2) NOT NULL DEFAULT 100000.00 CHECK (virtual_balance >= 0),
  starting_balance      NUMERIC(16,2) NOT NULL DEFAULT 100000.00,
  decisions             INTEGER      NOT NULL DEFAULT 0 CHECK (decisions >= 0),
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT profiles_lang_chk CHECK (preferred_language IN ('en','ar')),
  CONSTRAINT profiles_risk_chk CHECK (risk_level IS NULL OR risk_level IN ('conservative','moderate','aggressive'))
);

-- --------------------------------------------------- assessment questions ---
CREATE TABLE IF NOT EXISTS assessment_questions (
  id           SERIAL PRIMARY KEY,
  position     INTEGER      NOT NULL,
  competency   VARCHAR(40)  NOT NULL,
  domain_en    VARCHAR(80)  NOT NULL,
  domain_ar    VARCHAR(120) NOT NULL,
  question     TEXT         NOT NULL,          -- canonical (English) text
  question_en  TEXT         NOT NULL,
  question_ar  TEXT         NOT NULL,
  visual       VARCHAR(20),
  options      JSONB        NOT NULL,          -- [{key,text_en,text_ar,weight,signals{}}]
  scoring      JSONB        NOT NULL,          -- {right_en,right_ar,wrong_en,wrong_ar}
  is_active    BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT assessment_questions_position_unique UNIQUE (position)
);

-- --------------------------------------------- assessment results/answers ---
CREATE TABLE IF NOT EXISTS assessment_results (
  id                 SERIAL PRIMARY KEY,
  user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score              INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  risk_awareness     INTEGER NOT NULL CHECK (risk_awareness BETWEEN 0 AND 100),
  risk_profile       VARCHAR(20) NOT NULL,     -- conservative | moderate | aggressive
  investment_profile VARCHAR(20) NOT NULL,     -- Beginner | Intermediate | Advanced
  competencies       JSONB   NOT NULL,
  dimensions         JSONB   NOT NULL,
  journey            JSONB   NOT NULL,         -- ordered lesson positions
  note_en            TEXT,
  note_ar            TEXT,
  completed_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT assessment_results_profile_chk CHECK (risk_profile IN ('conservative','moderate','aggressive'))
);
CREATE INDEX IF NOT EXISTS idx_assessment_results_user ON assessment_results (user_id, completed_at DESC);

CREATE TABLE IF NOT EXISTS assessment_answers (
  id           SERIAL PRIMARY KEY,
  result_id    INTEGER NOT NULL REFERENCES assessment_results(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id  INTEGER NOT NULL REFERENCES assessment_questions(id) ON DELETE RESTRICT,
  answer       VARCHAR(8) NOT NULL,
  score        NUMERIC(4,2) NOT NULL CHECK (score BETWEEN 0 AND 1),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT assessment_answers_unique UNIQUE (result_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_assessment_answers_user ON assessment_answers (user_id);

-- --------------------------------------------------------------- assets -----
CREATE TABLE IF NOT EXISTS assets (
  id              SERIAL PRIMARY KEY,
  symbol          VARCHAR(16)  NOT NULL,
  name            VARCHAR(120) NOT NULL,
  name_ar         VARCHAR(160) NOT NULL,
  name_en         VARCHAR(120) NOT NULL,
  type            VARCHAR(24)  NOT NULL,
  price           NUMERIC(14,4) NOT NULL CHECK (price > 0),
  base_price      NUMERIC(14,4) NOT NULL CHECK (base_price > 0),
  risk_level      VARCHAR(12)  NOT NULL,
  expected_return NUMERIC(6,2) NOT NULL,
  volatility      NUMERIC(6,2) NOT NULL CHECK (volatility >= 0),
  description     TEXT         NOT NULL,
  description_ar  TEXT         NOT NULL,
  description_en  TEXT         NOT NULL,
  icon            VARCHAR(12)  NOT NULL DEFAULT '📈',
  is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT assets_symbol_unique UNIQUE (symbol),
  CONSTRAINT assets_type_chk CHECK (type IN ('stocks','real_estate','gold','energy','sukuk','bonds','funds','cash')),
  CONSTRAINT assets_risk_chk CHECK (risk_level IN ('low','medium','high'))
);
CREATE INDEX IF NOT EXISTS idx_assets_type ON assets (type) WHERE is_active;

CREATE TABLE IF NOT EXISTS asset_price_history (
  id         BIGSERIAL PRIMARY KEY,
  asset_id   INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  price      NUMERIC(14,4) NOT NULL CHECK (price > 0),
  event_id   INTEGER,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_price_history_asset ON asset_price_history (asset_id, recorded_at DESC);

-- -------------------------------------------------------- market events -----
CREATE TABLE IF NOT EXISTS market_events (
  id                  SERIAL PRIMARY KEY,
  code                VARCHAR(48)  NOT NULL,
  name                VARCHAR(120) NOT NULL,
  name_ar             VARCHAR(160) NOT NULL,
  name_en             VARCHAR(120) NOT NULL,
  description         TEXT NOT NULL,
  description_ar      TEXT NOT NULL,
  description_en      TEXT NOT NULL,
  severity            VARCHAR(12) NOT NULL,
  affected_asset_types JSONB NOT NULL,             -- ["stocks","gold"]
  price_impact        JSONB NOT NULL,              -- {"stocks":-4.2,"gold":1.8} percent
  duration_seconds    INTEGER NOT NULL CHECK (duration_seconds > 0),
  icon                VARCHAR(12) NOT NULL DEFAULT '📰',
  is_template         BOOLEAN NOT NULL DEFAULT TRUE,
  start_time          TIMESTAMPTZ,
  end_time            TIMESTAMPTZ,
  active              BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT market_events_code_unique UNIQUE (code),
  CONSTRAINT market_events_sev_chk CHECK (severity IN ('low','moderate','high','severe'))
);
CREATE INDEX IF NOT EXISTS idx_market_events_active ON market_events (active, end_time);

-- an occurrence of a template event (the live simulation timeline)
CREATE TABLE IF NOT EXISTS market_event_log (
  id          SERIAL PRIMARY KEY,
  event_id    INTEGER NOT NULL REFERENCES market_events(id) ON DELETE CASCADE,
  start_time  TIMESTAMPTZ NOT NULL DEFAULT now(),
  end_time    TIMESTAMPTZ NOT NULL,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  applied     BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_market_event_log_active ON market_event_log (active, end_time DESC);

CREATE TABLE IF NOT EXISTS market_state (
  id            SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  tick          BIGINT NOT NULL DEFAULT 0,
  status        VARCHAR(12) NOT NULL DEFAULT 'open',
  last_tick_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT market_state_status_chk CHECK (status IN ('open','closed','paused'))
);

-- ------------------------------------------------------------ portfolio -----
CREATE TABLE IF NOT EXISTS portfolio_holdings (
  id             SERIAL PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_id       INTEGER NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  quantity       NUMERIC(18,6) NOT NULL CHECK (quantity >= 0),
  average_price  NUMERIC(14,4) NOT NULL CHECK (average_price >= 0),
  invested_total NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (invested_total >= 0),
  realized_pl    NUMERIC(16,2) NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT portfolio_unique UNIQUE (user_id, asset_id)
);
CREATE INDEX IF NOT EXISTS idx_portfolio_user ON portfolio_holdings (user_id);

-- --------------------------------------------------------- transactions -----
CREATE TABLE IF NOT EXISTS transactions (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_id   INTEGER NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  type       VARCHAR(4) NOT NULL,
  quantity   NUMERIC(18,6) NOT NULL CHECK (quantity > 0),
  price      NUMERIC(14,4) NOT NULL CHECK (price > 0),
  total      NUMERIC(16,2) NOT NULL CHECK (total > 0),
  realized_pl NUMERIC(16,2) NOT NULL DEFAULT 0,
  balance_after NUMERIC(16,2) NOT NULL,
  timestamp  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT transactions_type_chk CHECK (type IN ('BUY','SELL'))
);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions (user_id, timestamp DESC);

-- portfolio value snapshots (performance chart)
CREATE TABLE IF NOT EXISTS portfolio_snapshots (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  net_worth   NUMERIC(16,2) NOT NULL,
  cash        NUMERIC(16,2) NOT NULL,
  holdings_value NUMERIC(16,2) NOT NULL,
  profit_loss NUMERIC(16,2) NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_snapshots_user ON portfolio_snapshots (user_id, recorded_at DESC);

-- --------------------------------------------------------------- learning ---
CREATE TABLE IF NOT EXISTS lessons (
  id            SERIAL PRIMARY KEY,
  slug          VARCHAR(60)  NOT NULL,
  position      INTEGER      NOT NULL,
  competency    VARCHAR(40)  NOT NULL,
  topic_en      VARCHAR(80)  NOT NULL,
  topic_ar      VARCHAR(120) NOT NULL,
  title_en      VARCHAR(120) NOT NULL,
  title_ar      VARCHAR(180) NOT NULL,
  icon          VARCHAR(12)  NOT NULL DEFAULT '📘',
  head_en       TEXT NOT NULL,
  head_ar       TEXT NOT NULL,
  body_en       TEXT NOT NULL,
  body_ar       TEXT NOT NULL,
  personal_en   TEXT NOT NULL,
  personal_ar   TEXT NOT NULL,
  exercise_prompt_en TEXT NOT NULL,
  exercise_prompt_ar TEXT NOT NULL,
  quiz_pool     JSONB NOT NULL,
  xp_reward     INTEGER NOT NULL DEFAULT 40 CHECK (xp_reward >= 0),
  coin_reward   INTEGER NOT NULL DEFAULT 120 CHECK (coin_reward >= 0),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT lessons_slug_unique UNIQUE (slug),
  CONSTRAINT lessons_position_unique UNIQUE (position)
);

CREATE TABLE IF NOT EXISTS lesson_progress (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id     INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  completed     BOOLEAN NOT NULL DEFAULT FALSE,
  quiz_correct  BOOLEAN,
  allocation    JSONB,
  completed_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT lesson_progress_unique UNIQUE (user_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS idx_lesson_progress_user ON lesson_progress (user_id);

-- historical crises (stage 3) --------------------------------------------------
CREATE TABLE IF NOT EXISTS crises (
  id          SERIAL PRIMARY KEY,
  code        VARCHAR(32) NOT NULL,
  position    INTEGER NOT NULL,
  payload     JSONB NOT NULL,            -- full bilingual crisis definition
  xp_reward   INTEGER NOT NULL DEFAULT 120,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT crises_code_unique UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS crisis_decisions (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  crisis_id   INTEGER NOT NULL REFERENCES crises(id) ON DELETE CASCADE,
  choice      VARCHAR(16) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crisis_decisions_unique UNIQUE (user_id, crisis_id)
);

-- AI scenarios (stage 4) -------------------------------------------------------
CREATE TABLE IF NOT EXISTS scenarios (
  id        SERIAL PRIMARY KEY,
  code      VARCHAR(40) NOT NULL,
  payload   JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT scenarios_code_unique UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS scenario_decisions (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_id  INTEGER NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  option_index INTEGER NOT NULL CHECK (option_index >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_scenario_decisions_user ON scenario_decisions (user_id);

-- ----------------------------------------------------------- gamification ---
CREATE TABLE IF NOT EXISTS achievements (
  id           SERIAL PRIMARY KEY,
  code         VARCHAR(40) NOT NULL,
  name_en      VARCHAR(80) NOT NULL,
  name_ar      VARCHAR(120) NOT NULL,
  description_en TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  icon         VARCHAR(12) NOT NULL DEFAULT '🏅',
  xp_reward    INTEGER NOT NULL DEFAULT 0,
  coin_reward  INTEGER NOT NULL DEFAULT 0,
  rule         JSONB NOT NULL,        -- {type:'lessons_completed', threshold:1}
  position     INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT achievements_code_unique UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS user_achievements (
  id             SERIAL PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id INTEGER NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  unlocked_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_achievements_unique UNIQUE (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS rewards (
  id           SERIAL PRIMARY KEY,
  code         VARCHAR(40) NOT NULL,
  kind         VARCHAR(20) NOT NULL,     -- challenge | milestone
  title_en     VARCHAR(120) NOT NULL,
  title_ar     VARCHAR(180) NOT NULL,
  reward_en    VARCHAR(80) NOT NULL,
  reward_ar    VARCHAR(120) NOT NULL,
  icon         VARCHAR(12) NOT NULL DEFAULT '🎯',
  icon_bg      VARCHAR(40) NOT NULL DEFAULT 'rgba(63,193,214,.15)',
  goal         INTEGER NOT NULL DEFAULT 1 CHECK (goal > 0),
  xp_reward    INTEGER NOT NULL DEFAULT 0,
  coin_reward  INTEGER NOT NULL DEFAULT 0,
  requires_stage INTEGER,
  position     INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT rewards_code_unique UNIQUE (code),
  CONSTRAINT rewards_kind_chk CHECK (kind IN ('challenge','milestone'))
);

CREATE TABLE IF NOT EXISTS user_rewards (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reward_id   INTEGER NOT NULL REFERENCES rewards(id) ON DELETE CASCADE,
  accepted    BOOLEAN NOT NULL DEFAULT FALSE,
  progress    INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  completed   BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  CONSTRAINT user_rewards_unique UNIQUE (user_id, reward_id)
);

-- ------------------------------------------------------------------ teams ---
CREATE TABLE IF NOT EXISTS teams (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(60) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  owner_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_sample   BOOLEAN NOT NULL DEFAULT FALSE,
  -- strategic-score components (sample teams seeded; real teams computed)
  risk_score  INTEGER NOT NULL DEFAULT 50 CHECK (risk_score BETWEEN 0 AND 100),
  div_score   INTEGER NOT NULL DEFAULT 50 CHECK (div_score BETWEEN 0 AND 100),
  cons_score  INTEGER NOT NULL DEFAULT 50 CHECK (cons_score BETWEEN 0 AND 100),
  resp_score  INTEGER NOT NULL DEFAULT 50 CHECK (resp_score BETWEEN 0 AND 100),
  logic_score INTEGER NOT NULL DEFAULT 50 CHECK (logic_score BETWEEN 0 AND 100),
  profit_score INTEGER NOT NULL DEFAULT 50 CHECK (profit_score BETWEEN 0 AND 100),
  pnl_pct     NUMERIC(6,2) NOT NULL DEFAULT 0,
  risk_pct    INTEGER NOT NULL DEFAULT 45 CHECK (risk_pct BETWEEN 0 AND 100),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT teams_name_unique UNIQUE (name)
);

CREATE TABLE IF NOT EXISTS team_members (
  id        SERIAL PRIMARY KEY,
  team_id   INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role      VARCHAR(10) NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT team_members_unique UNIQUE (team_id, user_id),
  CONSTRAINT team_members_one_team UNIQUE (user_id),      -- a user belongs to at most one team
  CONSTRAINT team_members_role_chk CHECK (role IN ('owner','member'))
);
CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members (team_id);

-- --------------------------------------------------------- ai coach log -----
CREATE TABLE IF NOT EXISTS ai_coach_messages (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question   TEXT NOT NULL,
  answer     TEXT NOT NULL,
  language   VARCHAR(5) NOT NULL DEFAULT 'en',
  source     VARCHAR(16) NOT NULL DEFAULT 'ai',   -- ai | fallback
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_messages_user ON ai_coach_messages (user_id, created_at DESC);

-- ------------------------------------------------------- updated_at hook ----
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated ON users;
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated ON user_profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_assets_updated ON assets;
CREATE TRIGGER trg_assets_updated BEFORE UPDATE ON assets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_holdings_updated ON portfolio_holdings;
CREATE TRIGGER trg_holdings_updated BEFORE UPDATE ON portfolio_holdings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

INSERT INTO market_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

INSERT INTO schema_migrations (name) VALUES ('001_init.sql')
  ON CONFLICT (name) DO NOTHING;

COMMIT;


-- ---------- 002_auth_providers_and_password_reset.sql ----------
-- ============================================================================
--  Risk & Rise — 002_auth_providers_and_password_reset.sql
--
--  Adds:
--    • federated identity columns (Google / Apple) and account linking
--    • email verification state
--    • password reset tokens (stored HASHED, with an expiry)
--
--  password_hash becomes NULLABLE: an account created purely through Google or
--  Apple has no password until the user sets one.
-- ============================================================================

BEGIN;

-- ------------------------------------------------------------- users -------
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_id              VARCHAR(64),
  ADD COLUMN IF NOT EXISTS apple_id               VARCHAR(64),
  ADD COLUMN IF NOT EXISTS auth_provider          VARCHAR(16)  NOT NULL DEFAULT 'password',
  ADD COLUMN IF NOT EXISTS email_verified         BOOLEAN      NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS avatar_url             TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at          TIMESTAMPTZ,
  -- reset token is stored as a SHA-256 hex digest, never in plaintext
  ADD COLUMN IF NOT EXISTS password_reset_token   CHAR(64),
  ADD COLUMN IF NOT EXISTS password_reset_expires TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS password_reset_sent_at TIMESTAMPTZ,
  -- bumped on password reset so previously issued JWTs stop working
  ADD COLUMN IF NOT EXISTS token_version          INTEGER      NOT NULL DEFAULT 0;

-- OAuth-only accounts have no password
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- an account must be reachable by at least one credential
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_has_a_credential;
ALTER TABLE users ADD CONSTRAINT users_has_a_credential
  CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL OR apple_id IS NOT NULL);

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_auth_provider_chk;
ALTER TABLE users ADD CONSTRAINT users_auth_provider_chk
  CHECK (auth_provider IN ('password', 'google', 'apple'));

-- one provider subject maps to exactly one account
CREATE UNIQUE INDEX IF NOT EXISTS users_google_id_unique ON users (google_id) WHERE google_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_apple_id_unique  ON users (apple_id)  WHERE apple_id  IS NOT NULL;

-- reset-token lookup is by hash; partial index keeps it tiny
CREATE INDEX IF NOT EXISTS users_password_reset_token_idx
  ON users (password_reset_token) WHERE password_reset_token IS NOT NULL;

-- existing rows were all password accounts
UPDATE users SET auth_provider = 'password' WHERE auth_provider IS NULL;

-- ------------------------------------------- password reset audit log ------
-- Records every reset REQUEST and USE. Holds no token material: it exists so
-- abuse is visible and so a used token can be proven single-use after the
-- column on `users` has been cleared.
CREATE TABLE IF NOT EXISTS password_reset_events (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
  email       VARCHAR(255) NOT NULL,
  event       VARCHAR(16)  NOT NULL,
  ip          VARCHAR(64),
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT password_reset_events_event_chk
    CHECK (event IN ('requested', 'sent', 'used', 'failed', 'skipped'))
);
CREATE INDEX IF NOT EXISTS password_reset_events_email_idx
  ON password_reset_events (lower(email), created_at DESC);
CREATE INDEX IF NOT EXISTS password_reset_events_user_idx
  ON password_reset_events (user_id, created_at DESC);

INSERT INTO schema_migrations (name) VALUES ('002_auth_providers_and_password_reset.sql')
  ON CONFLICT (name) DO NOTHING;

COMMIT;
