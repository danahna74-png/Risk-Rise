'use strict';
/**
 * oauthService — server-side verification of Google identity tokens.
 *
 * The browser obtains an ID token from Google and POSTs it here. This
 * service is the ONLY thing that decides whether that token is genuine:
 *
 *   • the RS256 signature is verified against the provider's published JWKS
 *     (fetched over HTTPS and cached by `jose`, with automatic key rollover);
 *   • `iss` must be the provider's issuer;
 *   • `aud` must be OUR client id — this is what stops a token minted for a
 *     different application being replayed against us;
 *   • `exp` / `iat` are enforced by `jose` with a small clock tolerance;
 *   • `nonce` is checked when the frontend supplied one.
 *
 * Nothing is trusted from the client beyond the token string itself. In
 * particular the email and the "email verified" flag are read out of the
 * verified token payload, never from the request body.
 */
const { createRemoteJWKSet, jwtVerify, decodeJwt } = require('jose');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

/* ---------------------------------------------------------- JWKS caches -- */
/* `jose` caches keys in memory and refetches on unknown `kid`, which is how
   provider key rotation is handled without a restart. */
const jwks = {};
function keySet(url) {
  if (!jwks[url]) {
    jwks[url] = createRemoteJWKSet(new URL(url), {
      timeoutDuration: env.OAUTH_TIMEOUT_MS,
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60_000
    });
  }
  return jwks[url];
}

/**
 * Classify a verification failure.
 *
 * Only a genuine inability to REACH the provider is a 503. Everything else —
 * bad signature, unknown `kid`, wrong issuer or audience, expired token — is an
 * invalid credential and must be a 401.
 *
 * ERR_JWKS_NO_MATCHING_KEY deserves care: it means the token's `kid` is absent
 * from Google's published key set. That is what a forged or foreign token
 * looks like, so it is a 401, not an outage. `jose` refetches the key set on
 * an unknown kid before raising it, so legitimate key rotation does not land
 * here.
 */
function providerDown(provider, err) {
  // eslint-disable-next-line no-console
  console.error(`[oauth] ${provider} verification failed:`, err && (err.code || err.name), '-', err && err.message);
  const code = err && (err.code || err.name);
  const message = (err && err.message) || '';

  const unreachable =
    code === 'ERR_JWKS_TIMEOUT' ||
    /fetch failed|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|socket hang up|network|timed? ?out/i.test(message);

  if (unreachable) {
    return ApiError.unavailable(
      `Could not reach ${provider} to verify your sign-in. Please try again, or use email and password.`,
      'OAUTH_PROVIDER_UNREACHABLE');
  }
  return ApiError.unauthorized(
    `That ${provider} sign-in could not be verified. Please try again.`, 'OAUTH_INVALID_TOKEN');
}

/* ------------------------------------------------------------- Google ---- */

/**
 * Verify a Google ID token (the `credential` from Google Identity Services).
 * @returns {{provider, subject, email, emailVerified, name, picture, raw}}
 */
async function verifyGoogle(idToken, { nonce } = {}) {
  if (!env.GOOGLE_ENABLED) {
    throw ApiError.badRequest('Google sign-in is not configured on this server.', 'GOOGLE_NOT_CONFIGURED');
  }
  if (typeof idToken !== 'string' || idToken.split('.').length !== 3) {
    throw ApiError.badRequest('A Google ID token is required.', 'MISSING_ID_TOKEN');
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, keySet(env.GOOGLE_JWKS_URL), {
      issuer: env.GOOGLE_ISSUERS,
      audience: env.GOOGLE_CLIENT_ID,
      clockTolerance: 60,
      maxTokenAge: '1h'
    }));
  } catch (err) {
    throw providerDown('Google', err);
  }

  if (nonce && payload.nonce !== nonce) {
    throw ApiError.unauthorized('Google sign-in could not be verified (nonce mismatch).', 'OAUTH_NONCE_MISMATCH');
  }
  if (!payload.sub) {
    throw ApiError.unauthorized('Google returned a token without a subject.', 'OAUTH_INVALID_TOKEN');
  }
  if (!payload.email) {
    throw ApiError.badRequest(
      'Your Google account did not share an email address, which Risk & Rise needs.', 'OAUTH_NO_EMAIL');
  }

  return {
    provider: 'google',
    subject: String(payload.sub),
    email: String(payload.email).toLowerCase(),
    // Google sends this as a boolean or the string "true"
    emailVerified: payload.email_verified === true || payload.email_verified === 'true',
    name: payload.name || payload.given_name || null,
    picture: payload.picture || null,
    raw: payload
  };
}

/** What the frontend needs to render the provider button. Public values only. */
function publicConfig() {
  return {
    google: { enabled: env.GOOGLE_ENABLED, client_id: env.GOOGLE_CLIENT_ID || null },
    password_reset: { enabled: true, email_delivery: env.SMTP_ENABLED }
  };
}

/** Debug helper — decodes without verifying. Never used for auth decisions. */
function peek(idToken) {
  try { return decodeJwt(idToken); } catch (e) { return null; }
}

module.exports = { verifyGoogle, publicConfig, peek };
