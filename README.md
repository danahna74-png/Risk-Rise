# Risk \& Rise

**An educational investment simulation platform — a real full-stack
application (Node.js/Express/PostgreSQL backend, bilingual vanilla-JS
frontend) that teaches investing fundamentals through a 7-stage guided
journey: profiling, interactive lessons, historical crises, AI-generated
scenarios, AI coaching, gamified rewards, and team competition.**

> ⚠️ \*\*Everything in Risk \& Rise is simulated.\*\* Balances, prices,
> portfolios, market events, teams, coaching and rewards are all generated
> by the simulation. Nothing here is real market data, real money, or
> financial advice, and the application never connects to a real financial
> system or brokerage.

\---

## Table of contents

1. [Project overview](#project-overview)
2. [Project objectives](#project-objectives)
3. [Features](#features)
4. [Technologies used](#technologies-used)
5. [Authentication system](#authentication-system)
6. [Google Sign-In integration](#google-sign-in-integration)
7. [Forgot Password and Reset Password](#forgot-password-and-reset-password)
8. [AI Coach](#ai-coach)
9. [Assessment module](#assessment-module)
10. [Learning module](#learning-module)
11. [Market simulation](#market-simulation)
12. [Portfolio management](#portfolio-management)
13. [Teams](#teams)
14. [Rewards and achievements](#rewards-and-achievements)
15. [System architecture overview](#system-architecture-overview)
16. [Project structure](#project-structure)
17. [Installation instructions](#installation-instructions)
18. [Environment variables](#environment-variables)
19. [Database setup](#database-setup)
20. [Running the application](#running-the-application)
21. [Testing](#testing)
22. [Security](#security)
23. [Screenshots](#screenshots)
24. [Future improvements](#future-improvements)
25. [Authors / contributors](#authors--contributors)
26. [Documentation](#documentation)

\---

## Project overview

Risk \& Rise began as a frontend-only prototype: every screen and interaction
existed, but all state lived in the browser's `localStorage`, all content was
hard-coded in JavaScript, and "signing in" was faked client-side — nothing
survived a cleared cache or a second device.

This repository is that same prototype turned into a working full-stack
product. The visual design and interaction model are untouched; underneath
them now sits a real Express REST API, a real PostgreSQL database, real
password-based and Google-based authentication, real transactional trading,
a real background market simulation, and a real (optional) AI coaching
integration. Progress, portfolios, teams and achievements persist across
sessions and devices instead of living only in one browser tab.

## Project objectives

* Teach investing fundamentals — risk, diversification, market behavior,
long-term thinking, emotional discipline — through **practice, not
lecture**: every concept is immediately applied in a simulated decision.
* Personalize the learning path to each user's actual assessed knowledge and
risk profile, rather than a single fixed curriculum.
* Let users **safely fail**: a market crash, a bad trade, or a panicked
decision in a historical crisis costs nothing but virtual money, and
becomes a teaching moment via the AI Coach.
* Reward the *right* behavior, not just the profitable one — the team
Strategic Leaderboard deliberately weights risk management,
diversification and consistency above raw profit.
* Do all of this as a genuine multi-user, multi-device product: authenticated
accounts, a real database, and no reliance on client-side state a user
could edit or lose.
* Be explicit, everywhere, that this is a simulation: no real money, no real
market data, and no real financial advice, enforced both in the UI copy
and in the AI Coach's system prompt.

\---

## Features

Risk \& Rise is organized around a **7-stage journey**, taken directly from
the product copy in `frontend/index.html`, plus three always-available
areas:

|Stage|What happens|
|-|-|
|**Stage 1 · AI Skill Assessment**|A scored quiz across 6 competencies produces an investor risk profile and a personalised 5-lesson learning order.|
|**Stage 2 · Interactive Learning**|Bilingual lessons with a personalised note, an exercise and a quiz; completion awards XP and coins.|
|**Stage 3 · Historical Crises**|The user lives through seeded historical market crises and makes a decision at each, followed by a debrief.|
|**Stage 4 · AI-Generated Market ("Live Scenarios")**|AI-flavoured market scenarios the user reacts to; every decision is recorded.|
|**Stage 5 · AI Coach ("Coach Insights")**|"Rise" answers questions grounded in the user's real profile, portfolio and progress.|
|**Stage 6 · Rewards \& Gamification**|XP, coins, streaks, achievements, challenges and milestones.|
|**Stage 7 · Banking Loyalty ("Concept integration")**|Closes the loop, tying the simulation's financial concepts together.|
|**Investment Simulation**|A live, continuously-ticking virtual market across 9 assets (stocks, real estate, gold, energy, sukuk, bonds, funds, cash), with atomic buy/sell trading.|
|**Strategic Leaderboard \& Teams**|Solo and team leaderboards ranked by a weighted Strategic Score, not raw profit.|
|**Settings \& language**|Full English/Arabic bilingual UI, including right-to-left layout for Arabic.|

Each of these is detailed in its own section below.

\---

## Technologies used

### Frontend technologies

* **Vanilla HTML5 / CSS3 / JavaScript** — no framework, no bundler, no build
step; the entire UI is `frontend/index.html` + `frontend/style.css` +
plain `<script>` modules
* **`frontend/js/api.js`** — the REST client: attaches the JWT bearer token,
centralises error handling and response mapping
* **`frontend/js/app.js`** — all application logic and screen wiring (\~2,000
lines), fully backed by the REST API (no simulated/local state left from
the original prototype)
* **`frontend/js/i18n.js`** — the English/Arabic bilingual dictionary,
including right-to-left layout support for Arabic
* **`frontend/js/sim.js`** — the Stage-3 historical market replay module
* **Google Identity Services** (`accounts.google.com/gsi/client`, loaded at
runtime) — renders Google's own sign-in button and returns a signed ID
token to the page

### Backend technologies

* **Node.js** (≥ 18, uses the native `fetch`) with **Express 4** as the web framework
* **Authentication** — `bcryptjs` (password hashing), `jsonwebtoken` (session JWTs), `jose` (RS256 verification of Google ID tokens against Google's published JWKS)
* **`nodemailer`** — sends password-reset email over SMTP
* **Security middleware** — `helmet` (security headers), `cors` (explicit origin allow-list), `express-rate-limit` (per-endpoint rate limiting)
* **`pg`** — the PostgreSQL driver, used with a connection pool and an explicit `BEGIN`/`COMMIT`/`ROLLBACK` transaction helper (`withTransaction`) for every operation that must be atomic (trading, password reset)
* **`dotenv`** — loads `backend/.env` in development

### Database technologies

* **PostgreSQL 13+** — the sole datastore; no ORM is used, all data access is hand-written parameterised SQL (`src/models/`, `src/services/`)
* **28 tables**, covering: users \& profiles, assessment questions/results/answers, assets \& price history, market events \& market state, portfolio holdings, transactions \& performance snapshots, lessons \& lesson progress, historical crises \& decisions, AI scenarios \& decisions, achievements \& rewards, teams \& team members, AI coach message log, password-reset audit log, and a `schema\_migrations` tracking table
* **A version-controlled migration runner** (`backend/src/scripts/migrate.js`) applies every file in `backend/migrations/` in order and records what has already run, so it is safe to re-run against an existing database
* **`database/schema.sql`** — the complete schema as a single file, for a one-shot `psql -f` setup instead of running migrations individually

### Testing \& tooling

* **`playwright`** (Chromium) — drives the real UI in a real browser for the `test:ui` and `test:authui` suites
* **`smtp-server`** — a real local SMTP sink used in tests, so password-reset email is asserted from the actual wire format Nodemailer sends, not mocked
* Real RSA-2048 keypairs and a local JWKS HTTP server are generated in `tests/auth.test.js` / `tests/authui.test.js`, so Google sign-in's RS256 verification path is tested for real, without needing live network access to Google

\---

## Authentication system

Two sign-in methods, both resolving to the same `users` row and the same JWT
shape:

|Method|Needs configuration?|What the server verifies|
|-|-|-|
|Email + password|No — always available|bcrypt hash comparison|
|Sign in with Google|`GOOGLE\_CLIENT\_ID`|The ID token's RS256 signature against Google's JWKS, plus `iss`, `aud`, `exp`/`iat` and `nonce`|

Session mechanics:

* Every sign-in path (password or Google) issues the same **JWT**, carrying
the user id, an issuer claim, an expiry (`JWT\_EXPIRES\_IN`, default `7d`),
and a `tv` (token version) claim.
* `requireAuth` middleware (`src/middleware/auth.js`) validates the JWT on
every protected route and rejects an expired, malformed, or revoked token
with a machine-readable `401`.
* An account created purely through Google has **no password**; a password
login attempt against it returns `401 USE\_OAUTH\_PROVIDER` naming Google
rather than a generic failure.
* A Google identity is linked to an **existing** password account only when
Google asserts the email address is verified — otherwise
`403 OAUTH\_EMAIL\_UNVERIFIED` — which is what stops an unverified address
being used to take over an existing account.

> \*\*Sign in with Apple was evaluated, fully implemented, and then
> deliberately removed\*\* from this deployment. There are no Apple routes,
> controllers, services, environment variables, or frontend code left.
> `google\_id` and `apple\_id` both remain as columns on `users`, and the
> `auth\_provider` check constraint still lists `apple`, solely to preserve
> any pre-existing Apple-linked accounts created before the removal — no
> code path creates, verifies, or signs in an Apple identity any more.

## Google Sign-In integration

Google sign-in uses **Google Identity Services' ID-token flow** — not the
authorization-code/redirect flow. There is no client secret and no redirect
URI anywhere in this project's Google integration.

**Frontend** (`frontend/js/app.js`, `initGoogle()`):

1. Loads `https://accounts.google.com/gsi/client` at runtime, only once
`GET /api/auth/providers` reports Google as enabled.
2. Calls `google.accounts.id.initialize({ client\_id, callback: onGoogleCredential, ... })`.
3. Calls `google.accounts.id.renderButton(...)`, mounting Google's own
sign-in button (required for the One Tap / FedCM flow across browsers).
4. On success, Google calls `onGoogleCredential(response)` with a signed
`credential` (the ID token), which is POSTed to the backend.

**Backend** (`src/services/oauthService.js`, `verifyGoogle()`):

1. Rejects immediately if `GOOGLE\_CLIENT\_ID` is not configured
(`400 GOOGLE\_NOT\_CONFIGURED`).
2. Verifies the token's RS256 signature against Google's published JWKS
(`GOOGLE\_JWKS\_URL`, cached and auto-rotated by `jose`).
3. Enforces `iss` (`GOOGLE\_ISSUERS`), `aud` (must equal **this app's**
`GOOGLE\_CLIENT\_ID` — what stops a token minted for a different
application from being replayed here), `exp`/`iat`, and `nonce` when
supplied.
4. Reads `sub`, `email`, `email\_verified`, `name` and `picture` **only from
the verified payload** — nothing from the request body is trusted.
5. Resolves the account: an existing Google-linked user signs in; an
existing password account with a matching, Google-verified email gets
Google linked to it; otherwise a new account is created with no password.
6. Issues the same JWT format as password sign-in.

**Server hardening for the popup flow**: `src/app.js` sets
`Cross-Origin-Opener-Policy: same-origin-allow-popups` (relaxed from
Helmet's stricter `same-origin` default) — without this, the Google sign-in
popup opens but can never hand its credential back to the page, because COOP
`same-origin` isolates it into a separate browsing-context group.

Full Google Cloud console setup (OAuth client type, authorized origins,
consent screen, test users) is in
[**`docs/AUTH\_SETUP.md`**](docs/AUTH_SETUP.md).

## Forgot Password and Reset Password

```
POST /api/auth/forgot-password  →  crypto.randomBytes(32) raw token, emailed once
                                    sha256(raw) stored in users.password\_reset\_token
                                    users.password\_reset\_expires = now() + 1 hour
POST /api/auth/reset-password   →  one transaction: timing-safe hash match,
                                    expiry check, bcrypt the new password,
                                    clear the token, token\_version += 1
```

* Only the token's **hash** is ever stored in the database — a database leak
yields hashes, not usable reset links.
* The token is **single-use**: it is cleared inside the same transaction
that writes the new password hash, so it cannot be redeemed twice.
* **One-hour expiry** (`RESET\_TOKEN\_TTL\_MINUTES`), plus an hourly sweep of
expired tokens.
* **No user enumeration**: the response body is byte-identical for a
registered address, an unregistered address, and a Google-only account
(whose owner instead receives an email explaining they sign in with
Google — no reset token is generated for it).
* Bumping `token\_version` on a successful reset invalidates every JWT issued
before it, so a stolen session does not survive a password change.
* Rate limited independently at both steps: 5 requests/hour per IP+email on
the request endpoint, 20 attempts/15 min on redemption — enough to make
guessing a 256-bit token computationally hopeless.
* Without SMTP configured, development prints the reset link to the console
and returns it as `dev\_reset\_link` in the response; production refuses to
send rather than silently dropping the reset.
* A confirmation email is sent after a successful reset, so a compromised
account is noticed.

\---

## AI Coach

"Rise" is the in-app AI coaching assistant (Stage 5).

```
Frontend  ──POST /api/ai/coach──▶  Express backend
                                        │  builds context: risk profile,
                                        │  investment experience, portfolio,
                                        │  recent transactions, active market
                                        │  event, learning progress, language
                                        ▼
                                    AI provider          (AI\_API\_KEY, server-side only)
                                        │
                                        ▼
                                   Express backend       (logs to PostgreSQL)
                                        │
                                        ▼
                                    Frontend
```

* The AI provider key (`AI\_API\_KEY`) lives **only** in the server process
environment and is never sent to, or readable by, the browser.
* The system prompt explicitly forbids Rise from claiming to be a licensed
financial advisor or giving real-money advice; every response carries an
educational disclaimer in the response's language (English or Arabic).
* Every question and answer is logged to `ai\_coach\_messages`, including
which `source` produced it (`ai` or `fallback`).
* **Resilience**: if `AI\_API\_KEY` is unset, or the provider errors, times
out, or returns something unusable, the coach automatically falls back to
a deterministic bilingual knowledge base grounded in the user's *real*
simulated portfolio and progress. The response is marked
`"source": "fallback"` with an explanatory note, and the rest of the
application is never affected by an AI outage.
* Configurable provider wire format (`AI\_PROVIDER=anthropic|openai`), model
(`AI\_MODEL`), endpoint (`AI\_API\_URL`) and timeout (`AI\_TIMEOUT\_MS`).

\---

## Assessment module

Stage 1. `POST /api/assessment/submit` (`src/services/assessmentService.js`)
scores a fixed set of seeded questions across **7 internal dimensions**
(knowledge, risk tolerance, decision confidence, confidence, market view,
diversification, long-term thinking), rolls them up into **6 named
competencies** (Fundamentals, Risk Management, Diversification, Market
Behavior, Long-Term Investing, Emotional Discipline), and derives:

* a **risk profile** — `conservative` / `moderate` / `aggressive`
* an **investment profile** — `Beginner` / `Intermediate` / `Advanced`
* a personalised **5-lesson journey order**, feeding directly into Stage 2

The scoring/dimension-averaging/journey-ordering math is ported verbatim
from the original prototype's client-side logic, now computed and persisted
server-side (`assessment\_results`, `assessment\_answers`) so
`GET /api/assessment/result` returns the same result on a brand-new session
or device — this exact behavior is covered by an automated regression test.

## Learning module

Stage 2. 13 seeded lessons (`src/services/learningService.js`), each
bilingual, matched 1:1 onto the assessment's five journey slots
(`fundamentals`, `risk-management`, `diversification`, `market-behavior`,
`long-term`). Each lesson carries a head/body explanation, a note
personalised from the user's assessment result, an exercise prompt, and a
quiz pool. Completing a lesson (`POST /api/learning/:id/complete`) awards XP
and coins and is persisted per user in `lesson\_progress`, so learning
progress follows the account across devices rather than resetting per
browser.

## Market simulation

`src/services/marketSimulationService.js` is the single source of truth for
the simulated market — the backend, not the browser, owns market state:

* A background timer (`SIM\_TICK\_SECONDS`, default 20s) advances every
asset's price using drift plus volatility noise.
* Each tick has a configurable chance (`SIM\_EVENT\_CHANCE`, default 0.22) of
triggering a seeded market event, which shifts prices across specific
affected asset types for a set duration before expiring.
* Every price change is logged to `asset\_price\_history`, which powers the
performance charts.
* `GET /api/market/status` and `/api/market/events` expose live state;
`POST /api/market/tick` and `/events/trigger` are authenticated
operator/testing hooks into the same tick logic the background timer uses.
* 9 assets are seeded across `stocks`, `real\_estate`, `gold`, `energy`,
`sukuk`, `bonds`, `funds` and `cash`, each with its own risk level,
expected return and volatility.

## Portfolio management

`src/services/portfolioService.js`. Every **buy or sell** runs inside a
single PostgreSQL transaction with explicit row locks:

```
validate order
  → lock user balance, existing holding, and the asset's current price
  → insert the transaction row
  → update the cash balance
  → update (or create) the holding, with weighted-average cost basis
  → COMMIT
```

A failure at any step **rolls back the entire order**, so a partially
applied trade — money deducted but no holding recorded, or the reverse — is
not possible. `GET /api/portfolio` returns live holdings valued at current
market price; `GET /api/portfolio/performance` returns a net-worth history
built from `portfolio\_snapshots`; `GET /api/transactions` returns the full,
immutable trade ledger. All money is virtual — `STARTING\_VIRTUAL\_BALANCE`
(default 100,000) seeds every new account, and no real payment or brokerage
integration exists anywhere in this codebase.

## Teams

`src/services/teamService.js`. A user belongs to at most one team at a time
(enforced by a unique database constraint, not just application logic).
Teams are ranked on a **Strategic Score**, deliberately weighted so the
educational point survives — raw profit counts for the least:

```
risk management        25%
diversification         20%
consistency              20%
crisis response          15%
investment logic         10%
profit                   10%
```

A real team's six score components are computed live from what its members
actually did — their assessment results, trades, and crisis/scenario
decisions. The seeded sample teams on the leaderboard keep fixed
illustrative values instead. Endpoints: create, join, leave, view team
detail, and a dedicated `GET /api/teams/leaderboard`.

## Rewards and achievements

Stage 6. `src/services/gamificationService.js` computes everything from what
a user has actually done — lessons completed, crises/scenarios decided,
trades made, distinct asset types held — never from client-reported values:

* **XP and coins** (coins are a virtual in-app currency with no real-world
value) awarded for lessons, trades, and decisions.
* **Login streaks**, tracked per day.
* **8 seeded achievements**, each rule-driven (e.g. lessons completed
≥ N, distinct asset types held ≥ N) and unlocked automatically.
* **10 seeded rewards**, split into `challenge` (ongoing, trackable
progress) and `milestone` (one-time) kinds.
* A global **leaderboard** (`GET /api/leaderboard`) alongside the team-level
Strategic Leaderboard described above.

\---

## System architecture overview

```
┌─────────────────────────────────────────────────────────────────────┐
│  BROWSER                                                              │
│  frontend/index.html + style.css + js/{app,api,i18n,sim}.js           │
│  - No build step, no framework                                        │
│  - Holds only: the signed JWT + device preferences (localStorage)     │
│  - Never touches PostgreSQL directly, never holds a secret key        │
└───────────────────────────────┬─────────────────────────────────────┘
                                 │  fetch()  →  /api/…  (JWT bearer auth)
                                 ▼
┌─────────────────────────────────────────────────────────────────────┐
│  EXPRESS BACKEND  (backend/src)                                       │
│                                                                         │
│  app.js         helmet · cors (origin allow-list) · JSON body parsing  │
│  routes/        the entire REST surface, one file                     │
│  middleware/    requireAuth (JWT) · errorHandler · per-endpoint        │
│                 rate limits (express-rate-limit)                      │
│  controllers/   request validation → calls a service → shapes response│
│  services/      business logic: assessment, learning, portfolio,      │
│                 market simulation, gamification, teams, AI coach,     │
│                 OAuth verification, mail                              │
│  models/        SQL data access (users, assets)                       │
│  config/        env loading + PostgreSQL connection pool /             │
│                 withTransaction(BEGIN…COMMIT/ROLLBACK) helper          │
│                                                                         │
│  A background timer inside marketSimulationService drives the live    │
│  market independently of any request.                                 │
└───────────┬─────────────────────────────────────────────┬────────────┘
            │                                              │
            ▼                                              ▼
┌───────────────────────────┐                 ┌──────────────────────────┐
│  PostgreSQL                │                 │  External services        │
│  28 tables — users,        │                 │  - Google Identity        │
│  assessment, assets,       │                 │    Services (ID-token     │
│  portfolio, transactions,  │                 │    verification only)     │
│  lessons, crises,          │                 │  - SMTP (Nodemailer,      │
│  scenarios, gamification,  │                 │    password-reset email)  │
│  teams, ai\_coach\_messages  │                 │  - AI provider            │
│  — all access via          │                 │    (Anthropic/OpenAI-     │
│  parameterised SQL, no ORM │                 │    compatible), optional  │
└───────────────────────────┘                 └──────────────────────────┘
```

Key architectural decisions:

* **The backend is the single source of truth** for market prices, account
balances, progress and scores — the frontend renders server state, it
never computes anything that matters and reports it back.
* **Every write that must be atomic uses a real database transaction** with
row locks (`withTransaction` in `config/database.js`), not
application-level "hope" — trading and password reset both go through it.
* **No secret ever reaches the browser** — the Google client ID is public by
design (there is no Google client *secret* in this flow), the AI API key
and SMTP credentials exist only in the server process's environment.
* **The frontend has zero build tooling** — it is served as static files
directly by the same Express app that serves the API (same-origin by
default, avoiding most CORS configuration in the common case).

\---

## Project structure

```
Risk-Rise/
├── frontend/
│   ├── index.html                every screen of the app (7-stage journey + market/teams/settings)
│   ├── style.css                  the original design system, extended
│   └── js/
│       ├── api.js                 REST client (JWT handling, error mapping)
│       ├── i18n.js                 the bilingual EN → AR dictionary
│       ├── app.js                  application logic, fully API-backed
│       ├── sim.js                  Stage-3 historical market replay module
│       └── app.original.js.bak     the original prototype script, kept for reference
│
├── backend/
│   ├── src/
│   │   ├── config/                env loading + PostgreSQL pool/transaction helper
│   │   ├── controllers/           request handling and validation
│   │   │   ├── authController.js, userController.js
│   │   │   ├── assessmentController.js, assetController.js
│   │   │   ├── portfolioController.js, marketController.js
│   │   │   ├── learningController.js, simulationController.js   (crises · scenarios · insights)
│   │   │   ├── gamificationController.js, teamController.js
│   │   │   └── aiController.js
│   │   ├── middleware/            auth (JWT), error handler, rate limits
│   │   ├── models/                 SQL data access (users, assets)
│   │   ├── routes/                 the entire REST surface (routes/index.js)
│   │   ├── services/               business logic — assessment, learning, portfolio,
│   │   │                           market simulation, gamification, teams, AI coach, OAuth, mail
│   │   ├── scripts/                migrate / seed / doctor / schema dump
│   │   └── server.js
│   ├── migrations/
│   │   ├── 001\_init.sql                                     core schema
│   │   └── 002\_auth\_providers\_and\_password\_reset.sql        federated auth + password reset
│   ├── seeds/                      assessment, lessons, assets, market events, gamification, crises, scenarios
│   ├── tests/                      api · sim · auth · ui · authui · regression · ai
│   ├── .env.example
│   └── package.json
│
├── database/schema.sql             complete schema (28 tables), recreatable from scratch
├── docs/API.md                     endpoint reference
├── docs/AUTH\_SETUP.md              Google Cloud and SMTP setup
├── docs/openapi.yaml                OpenAPI 3.0 specification
└── README.md
```

\---

## Installation instructions

### Requirements

* Node.js 18 or newer (uses the built-in `fetch`)
* PostgreSQL 13 or newer

### 1\. Install dependencies

```bash
cd backend
npm install
```

The frontend is static — no build step, no dependencies to install.

### 2\. Configure the environment

```bash
cd backend
cp .env.example .env
```

At minimum, set `DATABASE\_URL` and `JWT\_SECRET`:

```ini
PORT=4000
DATABASE\_URL=postgres://riskrise:riskrise@localhost:5432/riskandrise
JWT\_SECRET=<a long random string>
```

Google sign-in and reset email are each optional and switch themselves on
once their variables are filled in — the application runs fully without
either configured. See [Google Sign-In integration](#google-sign-in-integration)
above and `docs/AUTH\_SETUP.md`.

\---

## Environment variables

|Variable|Required|Default|Purpose|
|-|-|-|-|
|`PORT`|no|`4000`|HTTP port for the Express server|
|`NODE\_ENV`|no|`development`|`production` refuses to start without `JWT\_SECRET`|
|`DATABASE\_URL`|**yes**|—|PostgreSQL connection string|
|`DATABASE\_SSL`|no|`false`|`true` for hosted Postgres requiring TLS|
|`JWT\_SECRET`|**yes**|dev fallback|Signs and verifies JWTs|
|`JWT\_EXPIRES\_IN`|no|`7d`|Token lifetime|
|`AI\_API\_KEY`|no|empty|AI provider key — **server-side only**|
|`AI\_API\_URL`|no|Anthropic Messages API|AI endpoint|
|`AI\_MODEL`|no|`claude-sonnet-4-5`|Model identifier|
|`AI\_PROVIDER`|no|`anthropic`|`anthropic` or `openai` wire format|
|`AI\_TIMEOUT\_MS`|no|`20000`|Abort an AI call after this long|
|`CORS\_ORIGIN`|no|localhost list|Comma-separated allowed browser origins|
|`SIM\_TICK\_SECONDS`|no|`20`|Seconds between market simulation ticks|
|`SIM\_EVENT\_CHANCE`|no|`0.22`|Chance a tick starts a market event|
|`STARTING\_VIRTUAL\_BALANCE`|no|`100000`|Starting virtual balance for a new account|
|`APP\_URL`|no|`http://localhost:4000`|Public base URL — reset links are built from it|

**Sign in with Google**

|Variable|Required|Default|Purpose|
|-|-|-|-|
|`GOOGLE\_CLIENT\_ID`|no|empty|OAuth client ID. **Empty ⇒ the Google button is dimmed/disabled.** Public by design — there is no client secret in this flow|
|`GOOGLE\_ISSUERS`|no|`https://accounts.google.com,accounts.google.com`|Accepted `iss` values|
|`GOOGLE\_JWKS\_URL`|no|`https://www.googleapis.com/oauth2/v3/certs`|Where the signing keys are fetched from|
|`OAUTH\_TIMEOUT\_MS`|no|`8000`|Give up on the JWKS fetch after this long|

**Password reset email**

|Variable|Required|Default|Purpose|
|-|-|-|-|
|`RESET\_TOKEN\_TTL\_MINUTES`|no|`60`|Reset-token lifetime|
|`SMTP\_HOST`|no|empty|Empty ⇒ no mail sent (dev prints the link; production refuses)|
|`SMTP\_PORT`|no|`587`|`587` STARTTLS, `465` implicit TLS|
|`SMTP\_SECURE`|no|`false`|`true` only for port 465|
|`SMTP\_USER` / `SMTP\_PASS`|no|empty|SMTP credentials — **server-side only**|
|`SMTP\_TLS\_REJECT\_UNAUTHORIZED`|no|`true`|Set `false` only against a self-signed test SMTP server|
|`MAIL\_FROM`|no|`Risk \& Rise <no-reply@riskandrise.app>`|From header on reset emails|

Full reference with inline comments: [**`backend/.env.example`**](backend/.env.example).

\---

## Database setup

```bash
# 1. Create the role and database
psql -U postgres -c "CREATE ROLE riskrise LOGIN PASSWORD 'riskrise';"
psql -U postgres -c "CREATE DATABASE riskandrise OWNER riskrise;"

# 2. Apply migrations (idempotent — safe to re-run)
cd backend
npm run migrate                # or: npm run migrate -- --fresh   to drop and rebuild

# Equivalent one-shot alternative, applying the full schema directly:
#   psql -d riskandrise -f database/schema.sql

# 3. Seed reference data
npm run seed
```

The migration runner applies every file in `backend/migrations/` in order
and records what it has already applied in a `schema\_migrations` table, so
running it again against an existing database only adds what's missing.
`npm run db:reset` runs `migrate --fresh` and `seed` in one command.

Seeding loads 6 assessment questions, 13 lessons, 9 assets, 10 market
events, 3 historical crises, 8 AI scenarios, 8 achievements, 10 rewards, 4
sample leaderboard teams, and one clearly-labelled demo account:

```
demo@riskandrise.app  /  demo1234
```

`npm run doctor` checks the database the backend is *actually* connected to
against what it expects — reference data present, auth columns present,
sign-in methods configured — and is the first thing to run when anything
looks wrong.

\---

## Running the application

```bash
cd backend
npm start                  # or: npm run dev   for auto-restart on file change
```

```
\[db] connected to PostgreSQL
\[sim] market simulation running — one tick every 20s
\[api] Risk \& Rise backend listening on http://localhost:4000
```

The backend serves the frontend from the same origin, so the app is simply:

```
http://localhost:4000
```

To serve the frontend from a separate dev server instead (e.g. Vite, Live
Server, `python -m http.server`), add that exact origin to `CORS\_ORIGIN` in
`.env` — the API client auto-detects the backend at boot, or can be forced
with `?api=http://localhost:4000`.

\---

## Testing

```bash
cd backend
npm test                    # all seven suites, in order

npm run test:api            # 159 REST API assertions
npm run test:sim            #   9 market-simulation regression assertions
npm run test:auth           #  83 authentication assertions (Google OAuth + password reset)
npm run test:ui             # 153 browser assertions (Chromium via Playwright)
npm run test:authui         #  40 browser assertions for the sign-in flows
npm run test:regression     #  20 assertions for fixed production defects
npm run test:ai             #  42 AI Coach assertions (starts its own backend)
```

The backend must already be running for every suite except `test:ai`, which
starts its own instance. `tests/auth.test.js` and `tests/authui.test.js`
generate a real RSA-2048 key pair, serve a real JWKS endpoint, mint real
RS256 ID tokens, and run a real local SMTP server that captures what
Nodemailer actually sends — so the production verification and mail paths
execute unchanged in the test suite; the one thing they cannot prove is that
your own Google Cloud project is configured correctly, which needs one real
sign-in.

\---

## Security

* Passwords hashed with bcrypt (cost 10); the hash is never returned by any endpoint.
* Stateless JWT sessions with an issuer claim, expiry, and a `tv` (token version) claim; resetting a password bumps the version and ends every older session.
* Google ID tokens verified **server-side** (RS256 against Google's JWKS, plus issuer/audience/expiry/nonce) — never trusted from the client.
* `Cross-Origin-Opener-Policy: same-origin-allow-popups`, relaxed specifically so the Google sign-in popup can complete.
* Reset tokens: 256 bits from `crypto.randomBytes`, stored only as a SHA-256 hash, compared with `crypto.timingSafeEqual`, single-use, one-hour expiry.
* No user enumeration on the forgot-password endpoint.
* Every mutating endpoint sits behind `requireAuth`; users can only read/write their own rows.
* 100% parameterised SQL — no string interpolation into queries anywhere.
* Endpoint-specific rate limiting (global, auth, trading, AI, password reset, OAuth).
* Helmet security headers and an explicit CORS origin allow-list.
* Secrets live only in `.env` (git-ignored); no key or secret is ever sent to the browser.

\---

## Screenshots

> \_Add screenshots here to give new contributors and users a visual tour of
> the app. Suggested shots, in journey order:\_

|Screen|Screenshot|
|-|-|
|Onboarding / language selection|*add image*|
|Stage 1 — Assessment quiz \& result|*add image*|
|Stage 2 — Learning hub \& lesson|*add image*|
|Stage 3 — Historical crisis decision|*add image*|
|Stage 4 — AI-generated live scenario|*add image*|
|Stage 5 — AI Coach conversation|*add image*|
|Stage 6 — Rewards \& achievements|*add image*|
|Investment simulation — Market \& trading|*add image*|
|Portfolio \& performance chart|*add image*|
|Strategic Leaderboard \& Teams|*add image*|
|Sign-in screen (password + Google)|*add image*|

```md
<!-- Example, once images exist under e.g. docs/screenshots/ -->
!\[Assessment result](docs/screenshots/assessment-result.png)
```

\---

## Future improvements

Reasonable next steps for this codebase — none of these are implemented
today:

* **License file** — the repository currently declares no license; add one
(MIT, Apache-2.0, or a proprietary notice) before treating it as open for
reuse.
* **CI pipeline** — run `npm test` automatically on every push/PR (GitHub
Actions or similar); the test suite already exists and is fast enough to
gate merges.
* **Containerization** — a `Dockerfile` + `docker-compose.yml` (backend +
PostgreSQL) would remove the manual "create role, create database, run
migrations" setup steps for new contributors.
* **Refresh tokens** — the JWT is currently long-lived (`7d`) with no
refresh flow; a short-lived access token + refresh token pair would
reduce the exposure window of a leaked token.
* **Additional OAuth providers** — the OAuth verification layer
(`oauthService.js`) is already provider-generic; a new provider is mostly
a new `verifyX()` function plus frontend wiring, following the same
pattern Google uses.
* **Real-time updates** — market ticks and portfolio value currently update
on client poll/refresh; WebSockets or Server-Sent Events would let price
changes and market events push to the browser live.
* **Automated schema-drift detection** — `npm run doctor` already catches
missing columns manually; a scheduled check (or a pre-deploy step) could
run it automatically against production.
* **Structured logging / observability** — current logging is `console.log`
based; structured logs plus basic metrics (request latency, trade volume,
AI fallback rate) would help operating this beyond local development.
* **Localization beyond English/Arabic** — the i18n system is a flat
dictionary keyed by string, which would extend to additional languages
without an architecture change.

\---

## Authors / contributors

\## Author



DANAH NASSER ALDAWSARI 

Developer and maintainer of the Risk \& Rise platform.```

\---

## Documentation

* [`docs/API.md`](docs/API.md) — endpoint reference with request/response shapes
* [`docs/AUTH\_SETUP.md`](docs/AUTH_SETUP.md) — Google Cloud and SMTP setup
* [`docs/openapi.yaml`](docs/openapi.yaml) — OpenAPI 3.0 specification
* [`database/schema.sql`](database/schema.sql) — the full schema, recreatable from scratch

With the backend running, `GET /api` lists every route live and `/api/docs`
serves this documentation folder.

