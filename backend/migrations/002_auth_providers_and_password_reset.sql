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
