# Risk & Rise — authentication setup

Everything below is optional. With none of it configured, email + password
sign-in works exactly as before, and password reset still works in development
(the link is printed to the console instead of emailed).

The backend prints what is and is not configured on every start:

```
[auth] google sign-in: disabled — set GOOGLE_CLIENT_ID
[auth] reset links   : http://localhost:4000/?reset_token=…  (valid 60 min)
[mail] ⚠ no SMTP configured (SMTP_HOST empty). Reset emails are NOT sent;
```

> **Sign in with Apple is not part of this deployment.** It was evaluated and
> implemented, then deliberately removed — there are no Apple routes,
> controllers, services, environment variables, or frontend code left. The
> `google_id` and `apple_id` columns both remain on `users` for schema
> stability and to avoid breaking any pre-existing Apple-linked accounts, but
> no code path reads or writes `apple_id` for a new sign-in.

---

## 1. Sign in with Google

### What the server does

The browser gets an **ID token** from Google Identity Services and POSTs it to
`/api/auth/google`. The server verifies it before trusting anything in it:

* RS256 signature against Google's published JWKS (`https://www.googleapis.com/oauth2/v3/certs`)
* `iss` is `https://accounts.google.com`
* `aud` is **your** `GOOGLE_CLIENT_ID` — this is what stops a token issued for a
  different application being replayed at your API
* `exp` / `iat` within tolerance, and `nonce` when the client supplied one

There is **no client secret** in this flow, because no authorization code is
exchanged. The client ID is public by design.

### Google Cloud console steps

1. Open <https://console.cloud.google.com/> and select or create a project.
2. **APIs & Services → OAuth consent screen**
   - User type: *External* (or *Internal* for a Workspace-only deployment)
   - App name, support email, developer contact
   - Scopes: the defaults `openid`, `email`, `profile` are all that is needed
   - While the app is in *Testing*, add your own address under **Test users**
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Application type: **Web application**
   - Name: e.g. `Risk & Rise web`
   - **Authorised JavaScript origins** — the origin the page is served from:
     ```
     http://localhost:4000
     https://your-domain.example
     ```
   - **Authorised redirect URIs** — leave empty. Google Identity Services
     returns the credential to JavaScript; it does not redirect.
4. Copy the **Client ID** (it looks like `123456789-abc.apps.googleusercontent.com`).

### Configure

```ini
# backend/.env
GOOGLE_CLIENT_ID=123456789-abc.apps.googleusercontent.com
```

Restart the backend. The sign-in screen fetches `/api/auth/providers`, sees
Google is enabled, loads the GIS script and renders Google's button.

Before configuration, the button is not hidden — it stays visible, dimmed, with
a tooltip explaining it is not configured, and clicking it shows the same
message as a toast rather than attempting a sign-in. That is intentional: a
missing button reads as a removed feature, a dimmed one reads as what is
actually true. Once `GOOGLE_CLIENT_ID` is set, the button becomes active
automatically — no other frontend change is needed.

### Common problems

| Symptom | Cause |
|---|---|
| `origin is not allowed for the given client ID` | The exact origin (scheme + host + port) is missing from *Authorised JavaScript origins*. `http://localhost:4000` and `http://127.0.0.1:4000` are different entries. |
| Button is greyed out / does nothing when clicked | `GOOGLE_CLIENT_ID` unset — this is deliberate (see above), not a bug. Set it and restart. |
| Button is bright but the GIS script never loads | `GOOGLE_CLIENT_ID` is set but the GIS script (`accounts.google.com/gsi/client`) is blocked. Check the browser console and `/api/auth/providers`. |
| `401 OAUTH_INVALID_TOKEN` | The `aud` in the token is a different client ID than the server is configured with. |
| `403 OAUTH_EMAIL_UNVERIFIED` | Google did not mark the address verified, and a Risk & Rise account already exists for it. This is deliberate — see *Account linking* below. |

---

## 2. Account linking and takeover protection

When a verified Google identity arrives, the server resolves it in this order:

1. **An account already linked to that Google subject** → sign in.
2. **An account with the same email address** → link Google to it, then
   sign in — but **only if Google asserts the email is verified**.
3. **Otherwise** → create a new account with no password.

Step 2 is the security-critical one. Without the verified-email requirement,
anyone able to obtain a token for an unverified address could claim an existing
account. An unverified Google email is refused with `403 OAUTH_EMAIL_UNVERIFIED`.

A user who registered with a password and later signs in with Google keeps their
password: both routes reach the same account.

An account created purely through Google has **no password**. Attempting a
password login on it returns `401 USE_OAUTH_PROVIDER` naming Google. Such a
user can give themselves a password through *Forgot Password*.

---

## 3. Email (SMTP) for password reset

Nodemailer sends the reset mail. Configure any SMTP provider.

```ini
SMTP_HOST=smtp.example.com
SMTP_PORT=587          # 587 = STARTTLS, 465 = implicit TLS
SMTP_SECURE=false      # true only for port 465
SMTP_USER=apikey
SMTP_PASS=your-password-or-api-key
MAIL_FROM=Risk & Rise <no-reply@your-domain.example>
APP_URL=https://your-domain.example
```

The connection is verified at startup, so a wrong host or password is reported
immediately rather than at the moment a user needs a reset.

### Provider specifics

| Provider | Host | Port | Notes |
|---|---|---|---|
| **Gmail / Workspace** | `smtp.gmail.com` | 587 | Requires 2-Step Verification, then an **App Password** (Google Account → Security → App passwords). Your normal password will not work. |
| **SendGrid** | `smtp.sendgrid.net` | 587 | `SMTP_USER=apikey` literally; `SMTP_PASS` is the API key. |
| **Mailgun** | `smtp.mailgun.org` | 587 | Use the SMTP credentials from the domain's settings, not the API key. |
| **Amazon SES** | `email-smtp.<region>.amazonaws.com` | 587 | SES *SMTP credentials*, which are not your IAM keys. Sandbox mode only delivers to verified addresses. |
| **Mailtrap** | `sandbox.smtp.mailtrap.io` | 2525 | Captures everything; ideal for testing without sending real mail. |

Set SPF and DKIM for your sending domain, or reset emails will land in spam.

### Without SMTP

In development, leaving `SMTP_HOST` empty is fine: nothing is sent, the link is
logged, and `POST /api/auth/forgot-password` includes `dev_reset_link` in the
response so the flow is still walkable. In **production** the server refuses to
start a send with no SMTP configured rather than silently dropping a reset.

---

## 4. Password reset — how it works

```
User enters email
      ↓
POST /api/auth/forgot-password           ← always the same response
      ↓
crypto.randomBytes(32) → raw token       ← 256 bits, emailed once
sha256(raw) → users.password_reset_token ← only the hash is stored
users.password_reset_expires = now + 1h
      ↓
Nodemailer sends APP_URL/?reset_token=<raw>
      ↓
User opens the link → the app shows "Choose a new password"
      ↓
POST /api/auth/reset-password { token, password }
      ↓
one transaction:
  verify hash (timing-safe) → check expiry → bcrypt the new password
  → clear the token → token_version += 1 → COMMIT
      ↓
Every JWT issued before the reset stops working; the user is signed in with a new one.
```

**Properties**

* The raw token exists only in the email. A database leak yields hashes, not
  usable links.
* Single use: the token is cleared inside the same transaction that writes the
  new hash, so it cannot be redeemed twice.
* One hour expiry (`RESET_TOKEN_TTL_MINUTES`), plus an hourly sweep of expired
  tokens.
* **No user enumeration.** The response is byte-identical for a registered
  address, an unregistered one, and a Google-only account. Where an account
  exists but signs in with Google, its owner receives an email saying so — no
  reset token is generated.
* Resending is throttled to one email per address per minute, and the endpoint is
  rate limited to 5 requests per hour per IP + address.
* Redemption is rate limited to 20 attempts per 15 minutes, which makes guessing
  a 256-bit token hopeless.
* A confirmation email is sent after a successful reset, so a compromised
  account is noticed.

> **If `/api/auth/forgot-password` returns a bare "Something went wrong on our
> side"**, the near-certain cause is that migration `002_auth_providers_and_password_reset.sql`
> has not actually been applied to the database the backend is connected to, so
> `users.password_reset_token` does not exist and the `UPDATE` throws. `npm run
> doctor` checks the real columns (not just the migration-tracking table) and
> names exactly what is missing; `npm run migrate` fixes it. See *Forgot
> Password returns "Something went wrong on our side"* in the README's
> Troubleshooting section for the rare case where the tracking table itself has
> drifted from the schema.

---

## 5. Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/auth/providers` | Which sign-in methods this deployment offers (public values only) |
| `POST` | `/api/auth/google` | Verify a Google ID token, sign in or create the account |
| `POST` | `/api/auth/forgot-password` | Start a reset. Always answers the same way. |
| `GET` | `/api/auth/reset-password?token=` | Is this link still usable? |
| `POST` | `/api/auth/reset-password` | Set a new password and sign in |

---

## 6. Testing

```bash
cd backend
npm run test:auth     # token verification, linking, reset lifecycle
npm run test:authui   # the same flows driven through the browser
```

These suites do not call Google or a mail provider. They stand up:

* a real RSA-2048 key pair, a real JWKS endpoint and real RS256-signed ID
  tokens, so the production verification path runs unchanged;
* a real SMTP server that captures what Nodemailer actually delivers, so the
  email and its link are asserted from the wire.

What that **does** prove: signature verification, `kid` lookup, issuer and
audience enforcement, expiry, nonce, rejection of foreign and forged tokens,
account linking, the full reset lifecycle, and real SMTP delivery.

What it **cannot** prove: that your Google Cloud project is configured
correctly. That needs one real sign-in after you fill in the environment
variables.
