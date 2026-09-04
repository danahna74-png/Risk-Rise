'use strict';
/**
 * authService — federated sign-in (account resolution / linking) and the
 * password reset lifecycle.
 *
 * Security properties this file is responsible for:
 *
 *  • Reset tokens are 32 random bytes from crypto.randomBytes, sent to the user
 *    in the clear ONCE and stored only as a SHA-256 digest. A database leak
 *    therefore does not yield usable reset links.
 *  • Tokens are single-use (cleared on redemption) and expire after
 *    RESET_TOKEN_TTL_MINUTES (default 60).
 *  • Token lookup compares digests with a timing-safe comparison.
 *  • Resetting a password bumps `token_version`, which invalidates every JWT
 *    issued before the reset.
 *  • Federated sign-in only links to an existing local account when the
 *    provider asserts the email is verified. Without that check, anyone who
 *    could mint a token for an unverified address could take over an account.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../config/database');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const userModel = require('../models/userModel');
const mail = require('./mailService');

const PUBLIC_USER =
  'id, name, email, is_demo, created_at, auth_provider, email_verified, avatar_url, token_version';

/* ------------------------------------------------------------- helpers --- */

const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

/** Constant-time comparison of two hex digests of equal length. */
function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch (e) { return false; }
}

async function logResetEvent(client, { userId, email, event, ip, userAgent }) {
  const q = client ? client.query.bind(client) : query;
  try {
    await q(
      `INSERT INTO password_reset_events (user_id, email, event, ip, user_agent)
       VALUES ($1,$2,$3,$4,$5)`,
      [userId || null, email, event, (ip || '').slice(0, 64), (userAgent || '').slice(0, 500)]
    );
  } catch (err) {
    // auditing must never break the user-facing flow
    // eslint-disable-next-line no-console
    console.warn('[auth] could not write password_reset_events:', err.message);
  }
}

/* ------------------------------------------------- federated sign-in ----- */

/**
 * Resolve a verified provider identity to a Risk & Rise account.
 *
 * Order of resolution:
 *   1. an account already linked to this provider subject  → sign in
 *   2. an account with the same email                      → link, then sign in
 *      (only when the provider says the email is verified)
 *   3. otherwise                                           → create the account
 *
 * @returns {{user, created, linked}}
 */
async function findOrCreateFederatedUser(identity) {
  const { provider, subject, email, emailVerified, name, picture } = identity;
  const idColumn = 'google_id';

  return withTransaction(async client => {
    /* 1 — already linked */
    const bySubject = await client.query(
      `SELECT ${PUBLIC_USER} FROM users WHERE ${idColumn} = $1`, [subject]);
    if (bySubject.rows.length) {
      const user = bySubject.rows[0];
      await client.query(
        `UPDATE users SET last_login_at = now(), auth_provider = $2,
                          avatar_url = COALESCE($3, avatar_url),
                          email_verified = email_verified OR $4
          WHERE id = $1`,
        [user.id, provider, picture, !!emailVerified]);
      return { user, created: false, linked: false };
    }

    /* 2 — same email, link the provider onto the existing account */
    const byEmail = await client.query(
      `SELECT ${PUBLIC_USER}, password_hash FROM users WHERE lower(email) = lower($1) FOR UPDATE`, [email]);

    if (byEmail.rows.length) {
      if (!emailVerified) {
        // The provider did not vouch for this address, so it cannot be used to
        // reach an account that already exists.
        throw ApiError.forbidden(
          'Google did not confirm that this email address is verified, '
          + 'so it cannot be linked to an existing Risk & Rise account. Sign in with your password instead.',
          'OAUTH_EMAIL_UNVERIFIED');
      }
      const existing = byEmail.rows[0];
      const { rows } = await client.query(
        `UPDATE users
            SET ${idColumn} = $2,
                auth_provider = $3,
                email_verified = TRUE,
                avatar_url = COALESCE(avatar_url, $4),
                last_login_at = now()
          WHERE id = $1
        RETURNING ${PUBLIC_USER}`,
        [existing.id, subject, provider, picture]);
      return { user: rows[0], created: false, linked: true };
    }

    /* 3 — brand new account, no password */
    const displayName = (name && name.trim()) || email.split('@')[0];
    const { rows } = await client.query(
      `INSERT INTO users (name, email, password_hash, ${idColumn}, auth_provider, email_verified, avatar_url, last_login_at)
       VALUES ($1,$2,NULL,$3,$4,$5,$6, now())
       RETURNING ${PUBLIC_USER}`,
      [displayName, email, subject, provider, !!emailVerified, picture]);
    const user = rows[0];

    await client.query(
      `INSERT INTO user_profiles (user_id, virtual_balance, starting_balance)
       VALUES ($1,$2,$2) ON CONFLICT (user_id) DO NOTHING`,
      [user.id, env.STARTING_VIRTUAL_BALANCE]);

    return { user, created: true, linked: false };
  });
}

/* --------------------------------------------------- password reset ------ */

/**
 * Begin a password reset.
 *
 * ALWAYS resolves the same way regardless of whether the address exists, so the
 * endpoint cannot be used to discover which emails are registered. The work
 * done internally differs; the response does not.
 */
async function requestPasswordReset({ email, lang = 'en', ip, userAgent }) {
  const ttl = env.RESET_TOKEN_TTL_MINUTES;
  await logResetEvent(null, { email, event: 'requested', ip, userAgent });

  const { rows } = await query(
    `SELECT id, name, email, password_hash, auth_provider, password_reset_sent_at
       FROM users WHERE lower(email) = lower($1)`, [email]);

  // Unknown address: do the same amount of visible work and stop.
  if (!rows.length) {
    // eslint-disable-next-line no-console
    console.log(`[auth] password reset requested for an address with no account (${email}) — no email sent`);
    return { accepted: true };
  }

  const user = rows[0];

  // Account exists but signs in with a provider and has no password.
  if (!user.password_hash) {
    await logResetEvent(null, { userId: user.id, email, event: 'skipped', ip, userAgent });
    try {
      await mail.sendOauthOnlyNotice(user.email, { name: user.name, provider: user.auth_provider, lang });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[auth] could not send the provider-only notice:', err.message);
    }
    return { accepted: true };
  }

  // Throttle repeat requests without changing the response.
  if (user.password_reset_sent_at && Date.now() - new Date(user.password_reset_sent_at).getTime() < 60_000) {
    // eslint-disable-next-line no-console
    console.log(`[auth] password reset re-requested within 60s for user ${user.id} — not resending`);
    return { accepted: true };
  }

  const rawToken = crypto.randomBytes(32).toString('hex');   // 256 bits of entropy
  const tokenHash = sha256(rawToken);

  await query(
    `UPDATE users
        SET password_reset_token = $2,
            password_reset_expires = now() + ($3 || ' minutes')::interval,
            password_reset_sent_at = now()
      WHERE id = $1`,
    [user.id, tokenHash, String(ttl)]);

  const link = `${env.APP_URL}/?reset_token=${rawToken}`;

  try {
    await mail.sendPasswordReset(user.email, { name: user.name, link, ttlMinutes: ttl, lang });
    await logResetEvent(null, { userId: user.id, email, event: 'sent', ip, userAgent });
  } catch (err) {
    // Do not leave a live token behind if the mail could not go out.
    await query(
      'UPDATE users SET password_reset_token = NULL, password_reset_expires = NULL WHERE id = $1',
      [user.id]);
    await logResetEvent(null, { userId: user.id, email, event: 'failed', ip, userAgent });
    // eslint-disable-next-line no-console
    console.error('[auth] password reset email failed:', err.message);
    throw ApiError.unavailable(
      'We could not send the reset email right now. Please try again in a few minutes.', 'MAIL_SEND_FAILED');
  }

  // The raw token is returned ONLY in development, so the flow can be tested
  // without a mailbox. It is never included in production responses.
  const out = { accepted: true };
  if (env.NODE_ENV !== 'production' && !env.SMTP_ENABLED) {
    out.dev_reset_link = link;
    // eslint-disable-next-line no-console
    console.log(`[auth] DEV ONLY — reset link for ${user.email}: ${link}`);
  }
  return out;
}

/** Is this token currently valid? Used to decide whether to show the form. */
async function checkResetToken(rawToken) {
  if (typeof rawToken !== 'string' || !/^[a-f0-9]{64}$/i.test(rawToken)) {
    return { valid: false, reason: 'malformed' };
  }
  const hash = sha256(rawToken);
  const { rows } = await query(
    `SELECT id, email, password_reset_token, password_reset_expires
       FROM users WHERE password_reset_token = $1`, [hash]);
  if (!rows.length) return { valid: false, reason: 'unknown' };
  if (!safeEqualHex(rows[0].password_reset_token, hash)) return { valid: false, reason: 'unknown' };
  if (new Date(rows[0].password_reset_expires).getTime() <= Date.now()) {
    return { valid: false, reason: 'expired' };
  }
  return { valid: true, expires_at: rows[0].password_reset_expires };
}

/**
 * Redeem a reset token and set a new password.
 * The token is cleared inside the same transaction that writes the new hash,
 * so it can never be redeemed twice.
 */
async function resetPassword({ token, password, lang = 'en', ip, userAgent }) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    throw ApiError.badRequest('That reset link is not valid. Please request a new one.', 'RESET_TOKEN_INVALID');
  }
  const hash = sha256(token);

  const result = await withTransaction(async client => {
    const { rows } = await client.query(
      `SELECT id, name, email, password_reset_token, password_reset_expires
         FROM users
        WHERE password_reset_token = $1
        FOR UPDATE`, [hash]);

    if (!rows.length || !safeEqualHex(rows[0].password_reset_token, hash)) {
      throw ApiError.badRequest(
        'That reset link is not valid or has already been used. Please request a new one.',
        'RESET_TOKEN_INVALID');
    }
    const user = rows[0];

    if (new Date(user.password_reset_expires).getTime() <= Date.now()) {
      await client.query(
        'UPDATE users SET password_reset_token = NULL, password_reset_expires = NULL WHERE id = $1', [user.id]);
      throw ApiError.badRequest(
        'That reset link has expired. Please request a new one.', 'RESET_TOKEN_EXPIRED');
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await client.query(
      `UPDATE users
          SET password_hash = $2,
              password_reset_token = NULL,
              password_reset_expires = NULL,
              password_reset_sent_at = NULL,
              email_verified = TRUE,
              token_version = token_version + 1
        WHERE id = $1`,
      [user.id, passwordHash]);

    // ensure a profile exists (an OAuth-created account setting its first password)
    await client.query(
      `INSERT INTO user_profiles (user_id, virtual_balance, starting_balance)
       VALUES ($1,$2,$2) ON CONFLICT (user_id) DO NOTHING`,
      [user.id, env.STARTING_VIRTUAL_BALANCE]);

    return user;
  });

  await logResetEvent(null, { userId: result.id, email: result.email, event: 'used', ip, userAgent });

  try {
    await mail.sendResetConfirmed(result.email, { name: result.name, lang });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[auth] reset confirmation email failed (password WAS changed):', err.message);
  }

  const user = await userModel.findById(result.id);
  return { user };
}

/** Housekeeping: drop tokens that have already expired. */
async function purgeExpiredResetTokens() {
  const { rowCount } = await query(
    `UPDATE users SET password_reset_token = NULL, password_reset_expires = NULL
      WHERE password_reset_token IS NOT NULL AND password_reset_expires <= now()`);
  return rowCount;
}

module.exports = {
  findOrCreateFederatedUser,
  requestPasswordReset,
  checkResetToken,
  resetPassword,
  purgeExpiredResetTokens,
  sha256
};
