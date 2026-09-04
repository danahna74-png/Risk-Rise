# Risk & Rise — REST API reference

Base URL: `http://localhost:4000`
All endpoints live under `/api`. All request and response bodies are JSON.

Everything the API returns is **simulated educational data**. Balances, prices,
portfolios and market events are virtual.

---

## Conventions

### Authentication

Protected endpoints require a bearer token issued by `/api/auth/login` or
`/api/auth/register`:

```
Authorization: Bearer <jwt>
```

### Language

Most read endpoints accept `?lang=en|ar` (default `en`) and return localised
text alongside the `_en` / `_ar` fields. Write endpoints accept `lang` in the body.

### Errors

Every failure returns the same shape and an appropriate HTTP status:

```json
{ "error": { "code": "INSUFFICIENT_FUNDS", "message": "Not enough virtual balance…", "details": { } } }
```

| Status | Meaning |
|---|---|
| 400 | Malformed request or failed validation |
| 401 | Missing / invalid / expired / revoked token, or bad credentials |
| 403 | Authenticated but not allowed (e.g. joining a sample team) |
| 404 | Resource does not exist |
| 409 | Conflict (duplicate email, duplicate team membership) |
| 422 | Valid request the simulation cannot satisfy (insufficient funds/quantity, allocation ≠ 100%) |
| 429 | Rate limited |
| 500 / 503 | Server or database problem (never leaks internals) |

Common codes: `VALIDATION`, `UNAUTHORIZED`, `TOKEN_EXPIRED`, `TOKEN_INVALID`,
`EMAIL_TAKEN`, `NO_ACCOUNT`, `BAD_PASSWORD`, `ASSET_NOT_FOUND`,
`INSUFFICIENT_FUNDS`, `INSUFFICIENT_QUANTITY`, `NO_HOLDING`, `INVALID_QUANTITY`,
`INVALID_ALLOCATION`, `ALREADY_IN_TEAM`, `ALREADY_MEMBER`, `TEAM_NAME_TAKEN`,
`SAMPLE_TEAM`, `RATE_LIMITED`, `DB_UNAVAILABLE`, `TOKEN_REVOKED`, `USE_OAUTH_PROVIDER`,
`OAUTH_INVALID_TOKEN`, `OAUTH_NONCE_MISMATCH`, `OAUTH_EMAIL_UNVERIFIED`, `OAUTH_NO_EMAIL`,
`OAUTH_PROVIDER_UNREACHABLE`, `RESET_TOKEN_INVALID`, `RESET_TOKEN_EXPIRED`, `MAIL_SEND_FAILED`.

### Rate limits

| Scope | Limit |
|---|---|
| All `/api` | 300 requests / minute |
| `/api/auth/register`, `/api/auth/login` | 40 failed attempts / 15 min |
| `/api/auth/google` | 30 / 15 min |
| `/api/auth/forgot-password` | 5 / hour per IP + address |
| `/api/auth/reset-password` | 20 / 15 min |
| `/api/portfolio/buy`, `/api/portfolio/sell` | 120 / minute per user |
| `/api/ai/coach` | 20 / minute per user |

---

## Health

### `GET /health`

```json
{ "status": "ok", "database": "connected", "ai_configured": false,
  "uptime_seconds": 812, "time": "2026-09-02T07:41:29.860Z" }
```

### `GET /api`

Lists the API name, version and every available endpoint.

---

## Authentication

### `POST /api/auth/register`

```json
{ "name": "Sara", "email": "sara@example.com", "password": "secret123",
  "preferred_language": "en", "investment_experience": "beginner" }
```

`201` →

```json
{ "token": "eyJ…",
  "user": { "id": 7, "name": "Sara", "email": "sara@example.com", "is_demo": false, "created_at": "…" },
  "profile": { "user_id": 7, "risk_level": null, "investment_experience": "beginner",
               "preferred_language": "en", "xp": 0, "coins": 0, "streak": 1,
               "virtual_balance": 100000, "starting_balance": 100000, "decisions": 0 } }
```

Errors: `400 VALIDATION`, `409 EMAIL_TAKEN`.

### `POST /api/auth/login`

```json
{ "email": "sara@example.com", "password": "secret123" }
```

`200` → same shape as register. Errors: `401 NO_ACCOUNT`, `401 BAD_PASSWORD`.

### `POST /api/auth/logout`

`200` → `{ "ok": true, "message": "Signed out. Discard the token on the client." }`
(JWTs are stateless; the client discards the token.)

### `GET /api/auth/providers`

Which sign-in methods this deployment offers. Public values only — no secrets.

```json
{ "google": { "enabled": true, "client_id": "123-abc.apps.googleusercontent.com" },
  "password_reset": { "enabled": true, "email_delivery": true } }
```

### `POST /api/auth/google`

```json
{ "credential": "<Google ID token>", "nonce": "optional" }
```

The server verifies the RS256 signature against Google's JWKS and enforces
`iss`, `aud` (= your `GOOGLE_CLIENT_ID`), `exp` and `nonce` before trusting any
claim. `201` when the account is created, `200` when it already existed.

```json
{ "token": "eyJ…", "user": { "…", "auth_provider": "google", "email_verified": true },
  "profile": { … }, "provider": "google",
  "account_created": true, "account_linked": false }
```

Errors: `400 MISSING_ID_TOKEN`, `400 GOOGLE_NOT_CONFIGURED`, `400 OAUTH_NO_EMAIL`,
`401 OAUTH_INVALID_TOKEN`, `401 OAUTH_NONCE_MISMATCH`,
`403 OAUTH_EMAIL_UNVERIFIED` (the provider did not verify an address that
already belongs to an account — deliberate takeover protection),
`503 OAUTH_PROVIDER_UNREACHABLE`.

### `POST /api/auth/forgot-password`

```json
{ "email": "sara@example.com", "lang": "en" }
```

**Always** `200` with the same body, whether or not the address has an account —
this endpoint cannot be used to discover registered emails.

```json
{ "ok": true,
  "message": "If an account exists for that email, we have sent it a password reset link…" }
```

In development with no SMTP configured, `dev_reset_link` is also returned so the
flow stays testable. It is never present when SMTP is configured, and never in
production.

Behind the identical response: a `crypto.randomBytes(32)` token is emailed, and
only its SHA-256 digest is stored with a one-hour expiry. An account that signs
in with Google gets an email explaining that instead, and no token.

Rate limited to 5 requests per hour per IP + address; one email per address per minute.

### `GET /api/auth/reset-password?token=…`

`{ "valid": true, "reason": null }` or `{ "valid": false, "reason": "expired" | "unknown" | "malformed" }`.

### `POST /api/auth/reset-password`

```json
{ "token": "<64 hex chars>", "password": "newpassword", "confirm_password": "newpassword", "lang": "en" }
```

Single use: the token is cleared in the same transaction that writes the new
bcrypt hash. `token_version` is incremented, which invalidates every JWT issued
before the reset. The user is signed in with a fresh token.

Errors: `400 RESET_TOKEN_INVALID`, `400 RESET_TOKEN_EXPIRED`,
`400 PASSWORD_MISMATCH`, `400 VALIDATION`, `429 RATE_LIMITED`.

> After a reset, an old JWT returns `401 TOKEN_REVOKED`.

### `GET /api/auth/me` 🔒

`200` → `{ "user": {…}, "profile": {…} }`. `401` when the token is missing, invalid or expired.

---

## Profile

### `GET /api/users/profile?lang=en` 🔒

```json
{ "profile": {…},
  "stats": { "lessons_completed": 3, "crises_completed": 1, "scenarios_completed": 2,
             "transactions": 6, "distinct_asset_types": 4, "streak": 2, "xp": 640, "coins": 980 },
  "assessment": { "score": 74, "risk_profile": "moderate", "investment_profile": "Intermediate", … } }
```

### `PUT /api/users/profile` 🔒

Body may contain `name`, `preferred_language` (`en`|`ar`),
`investment_experience` (`beginner`|`intermediate`|`advanced`), `financial_goal`.

### `POST /api/users/streak` 🔒

Marks today's activity and returns `{ "streak": 3, "streak_last_day": "2026-09-02", "achievements_unlocked": [] }`.

### `POST /api/users/reset` 🔒

Clears the user's whole journey (assessment, learning, crises, scenarios,
portfolio, transactions, achievements, rewards, team membership) and restores the
starting virtual balance. Runs in one transaction. The account is kept.

---

## Assessment

### `GET /api/assessment/questions?lang=en`

```json
{ "count": 6,
  "questions": [ { "id": 1, "position": 1, "competency": "fundamentals",
                   "domain": "Fundamentals", "question": "Investing is best understood as…",
                   "visual": null,
                   "options": [ { "key": "A", "text": "A way to get rich this week", … } ],
                   "feedback": { "right": "…", "wrong": "…" } } ] }
```

Scoring weights and profile signals are deliberately **not** sent to the client —
the server scores every answer.

### `POST /api/assessment/check`

`{ "question_id": 1, "answer": "C", "lang": "en" }` →
`{ "question_id": 1, "answer": "C", "is_correct": true, "feedback": "Correct — …" }`

### `POST /api/assessment/submit` 🔒

```json
{ "answers": [ { "question_id": 1, "answer": "C" }, … ], "lang": "en" }
```

All questions must be answered. `201` →

```json
{ "result": { "id": 12, "score": 74, "risk_awareness": 68,
              "risk_profile": "moderate", "risk_profile_label": "Moderate",
              "investment_profile": "Intermediate", "note": "…",
              "competencies": { "fundamentals": 100, … },
              "dimensions": { "knowledge": 82, "riskTol": 61, … },
              "journey": [1, 2, 0, 4, 3],
              "strength": { "key": "risk", "label": "Risk Management", "score": 100 },
              "watch":    { "key": "market", "label": "Market Behavior", "score": 30 } },
  "xp": 60, "coins": 100, "risk_level": "moderate",
  "achievements_unlocked": [ { "code": "assessment_complete", … } ] }
```

Errors: `400 INCOMPLETE`, `400 INVALID_ANSWER`, `400 DUPLICATE_ANSWER`.

### `GET /api/assessment/result?lang=en` 🔒

`200` → `{ "result": {…}, "answers": [ { "question_id": 1, "answer": "C", "score": 1 } ] }`
`404 NO_RESULT` if the assessment has not been taken.

---

## Assets

### `GET /api/assets?lang=en&type=stocks`

```json
{ "count": 9,
  "assets": [ { "id": 1, "symbol": "TASI", "name": "Saudi Equity Index Basket",
                "type": "stocks", "price": 112.4, "base_price": 112.4, "change_pct": 0,
                "risk_level": "high", "expected_return": 8.5, "volatility": 14,
                "description": "…", "icon": "🏢" } ],
  "disclaimer": "Simulated educational assets — prices are generated and are not real market data." }
```

Types: `stocks`, `real_estate`, `gold`, `energy`, `sukuk`, `bonds`, `funds`.

### `GET /api/assets/:id?lang=en&points=60`

`200` → `{ "asset": {…}, "history": [ { "price": 112.6, "at": "…", "event_id": 4 } ] }`

---

## Portfolio

### `GET /api/portfolio?lang=en` 🔒

```json
{ "cash": 94120.55, "virtual_balance": 94120.55, "starting_balance": 100000,
  "holdings_value": 5910.20, "invested_cost": 5879.45, "net_worth": 100030.75,
  "unrealised_pl": 30.75, "unrealised_pl_pct": 0.52,
  "total_profit_loss": 30.75, "total_profit_loss_pct": 0.03,
  "diversification_score": 71, "distinct_asset_types": 3,
  "allocation": [ { "asset_id": 1, "symbol": "TASI", "type": "stocks", "weight_pct": 2.8 } ],
  "by_type": { "stocks": 2810.5, "gold": 2450.0 },
  "holdings": [ { "asset_id": 1, "symbol": "TASI", "quantity": 25,
                  "average_price": 112.4, "current_price": 112.9,
                  "cost_basis": 2810, "current_value": 2822.5,
                  "profit_loss": 12.5, "profit_loss_pct": 0.44, "realized_pl": 0 } ],
  "currency": "SAR (virtual)", "disclaimer": "…" }
```

### `POST /api/portfolio/buy` 🔒
### `POST /api/portfolio/sell` 🔒

```json
{ "asset_id": 1, "quantity": 25, "lang": "en" }
```

`BUY` also accepts `{ "asset_id": 1, "amount": 5000 }` to buy by cash value.

`201` →

```json
{ "ok": true,
  "transaction": { "id": 44, "type": "BUY", "asset_id": 1, "symbol": "TASI",
                   "quantity": 25, "price": 112.4, "total": 2810,
                   "realized_pl": 0, "timestamp": "…" },
  "virtual_balance": 97190,
  "holding": { "asset_id": 1, "quantity": 25, "average_price": 112.4 },
  "portfolio": { … }, "xp": 640, "coins": 980,
  "achievements_unlocked": [ … ], "market": { … } }
```

**Atomicity.** The whole order runs inside one PostgreSQL transaction with row
locks on the asset, the balance and the holding:

```
validate auth → validate asset → validate quantity → validate balance/holding
  → INSERT transaction → UPDATE balance → UPSERT holding → COMMIT
```

Any failure at any step `ROLLBACK`s everything — a partially applied order is
impossible.

Errors: `400 INVALID_QUANTITY`, `404 ASSET_NOT_FOUND`, `422 INSUFFICIENT_FUNDS`,
`422 INSUFFICIENT_QUANTITY`, `422 NO_HOLDING`.

### `GET /api/portfolio/performance?lang=en` 🔒

Net worth, realised and unrealised P/L, trade counts, best and worst holding,
snapshot history and exposure by asset type.

### `GET /api/transactions?limit=50&offset=0&type=BUY&asset_id=1` 🔒

`200` → `{ "total": 6, "transactions": [ … ] }` — the user's own transactions only.

---

## Market

### `GET /api/market/status?lang=en`

```json
{ "status": "open", "is_open": true, "tick": 214,
  "last_tick_at": "…", "tick_seconds": 20, "next_tick_in": 12, "assets_tracked": 9,
  "active_event": { "id": 4, "code": "recession", "name": "Recession warning",
                    "severity": "severe", "icon": "🐻",
                    "affected_asset_types": ["stocks","energy","real_estate","bonds","gold","funds"],
                    "price_impact": { "stocks": -8.5, "gold": 4.2, … },
                    "duration_seconds": 240, "seconds_remaining": 187, "active": true },
  "active_events": [ … ],
  "disclaimer": "Educational simulation using virtual money — …" }
```

### `GET /api/market/events?lang=en&limit=12`

`{ "active": [ … ], "recent": [ … ], "catalogue": [ … ] }` — the catalogue is the
10 configurable event templates stored in the database.

### `POST /api/market/events/trigger` 🔒

`{ "code": "rate_hike" }` (omit `code` for a random event). Starts the event,
applies the first slice of its impact immediately, and returns the event plus the
user's portfolio value before and after.

Errors: `404 EVENT_NOT_FOUND`.

### `POST /api/market/tick` 🔒

Advances the simulation by one tick. Used by tests and demo controls.

---

## Learning

### `GET /api/learning?lang=en` 🔒

```json
{ "journey": [ { "id": 2, "slug": "risk-management", "topic": "Risk Management",
                 "title": "Don't bet the farm", "icon": "⚖️", "completed": false } ],
  "library": [ … ],
  "lessons": [ … ],
  "progress": { "journey_completed": 1, "journey_total": 5,
                "completed": 1, "total": 13, "percent": 8 } }
```

`journey` is the five core lessons ordered by the user's assessment result.

### `GET /api/learning/progress?lang=en` 🔒
### `GET /api/learning/:id?lang=en` 🔒

`:id` accepts a numeric id or a slug. Returns the lesson plus its quiz pool.

### `POST /api/learning/:id/complete` 🔒

```json
{ "quiz_correct": true, "allocation": { "stocks": 60, "bonds": 25, "gold": 15 }, "lang": "en" }
```

The allocation must total exactly 100 (`422 INVALID_ALLOCATION` otherwise).
`200` →

```json
{ "lesson_id": 2, "completed": true, "first_completion": true,
  "xp_awarded": 40, "coins_awarded": 120, "xp": 680, "coins": 1100, "streak": 2,
  "achievements_unlocked": [ … ], "progress": { … }, "next_lesson": { … } }
```

Repeating a lesson updates the record but pays out **once** (`xp_awarded: 0`).

---

## Crises, scenarios and insights

### `GET /api/crises` 🔒
`{ "count": 3, "completed": 1, "all_completed": false, "crises": [ … ] }`

### `POST /api/crises/:id/decide` 🔒
`{ "choice": "hold" }` → verdict, AI debrief, timeline, XP and unlock state.
`400 INVALID_CHOICE` for a choice the crisis does not offer.

### `GET /api/scenarios` 🔒
### `POST /api/scenarios/:id/decide` 🔒
`{ "option_index": 1 }` → the outcome, mentor feedback and investing lesson.

### `GET /api/insights?lang=en` 🔒
Decisions logged, learning progress, risk level, diversification, performance
narrative, mistake pattern, strengths and watch-areas.

---

## Gamification

### `GET /api/rewards?lang=en` 🔒
`{ "xp": …, "coins": …, "streak": …, "stats": {…}, "challenges": [ … ], "milestones": [ … ] }`

### `POST /api/rewards/:code/accept` 🔒
### `POST /api/rewards/:code/progress` 🔒
`{ "increment": 1 }` — completing a challenge pays its XP/coins exactly once.

### `GET /api/achievements?lang=en` 🔒
Every achievement with `unlocked`, `unlocked_at` and progress toward its threshold.

### `GET /api/achievements/user?lang=en` 🔒
`{ "unlocked": [ … ], "locked": [ … ], "stats": { … } }`

### `GET /api/leaderboard?lang=en&limit=25` 🔒
Players ranked by XP (with net worth and return), plus the team leaderboard.

---

## Teams

### `GET /api/teams` 🔒
`{ "count": 5, "teams": [ … ], "my_team": { … } | null }`

### `POST /api/teams` 🔒
`{ "name": "Balanced Builders", "description": "…" }` → `201`.
Errors: `409 ALREADY_IN_TEAM`, `409 TEAM_NAME_TAKEN`.

### `GET /api/teams/:id` 🔒
Team with `member_list` and the Strategic Score breakdown.

### `POST /api/teams/:id/join` 🔒
Errors: `409 ALREADY_MEMBER`, `409 ALREADY_IN_TEAM`, `403 SAMPLE_TEAM`, `404 TEAM_NOT_FOUND`.
A database `UNIQUE (user_id)` constraint on `team_members` guarantees one team per user.

### `POST /api/teams/:id/leave` 🔒
Ownership transfers to the longest-standing member; an empty non-sample team is removed.
`400 NOT_A_MEMBER` if the user is not in that team.

### `GET /api/teams/leaderboard?lang=en` 🔒

```json
{ "teams": [ … ], "best": { … },
  "why": "Team Beta leads with a Strategic Score of 84 …",
  "weights": { "risk": 0.25, "div": 0.20, "cons": 0.20, "resp": 0.15, "logic": 0.10, "profit": 0.10 },
  "disclaimer": "⚠︎ Sample team names and scores are illustrative …" }
```

Strategic Score = risk management 25% · diversification 20% · consistency 20% ·
crisis response 15% · investment logic 10% · **profit 10%** — so disciplined
teams beat higher-profit ones.

---

## AI Coach

### `POST /api/ai/coach` 🔒

```json
{ "question": "Why did my portfolio change?", "lang": "en" }
```

`200` →

```json
{ "question": "Why did my portfolio change?",
  "answer": "…",
  "language": "en",
  "source": "ai" | "fallback",
  "note": null | "AI provider unavailable — answered from the built-in educational knowledge base.",
  "is_licensed_advice": false,
  "disclaimer": "Educational simulation guidance — not financial advice.",
  "context_used": { "risk_profile": "moderate", "investment_experience": "beginner",
                    "holdings": 3, "recent_transactions": 5,
                    "active_market_event": "Recession warning", "lessons_completed": 2 } }
```

The backend builds the context (risk profile, experience, portfolio, recent
transactions, active market event, learning progress, language), calls the AI
provider with `AI_API_KEY`, and returns only the answer. **The key is never sent
to the browser.** If the provider fails, times out or is not configured, the
response still succeeds with `"source": "fallback"`.

Errors: `400 EMPTY_QUESTION`, `400 QUESTION_TOO_LONG`, `401`, `429`.

### `GET /api/ai/history?limit=25` 🔒
### `GET /api/ai/suggestions?lang=en` 🔒
`{ "suggestions": [ … ], "ai_configured": false, "mode": "fallback", "disclaimer": "…" }`
