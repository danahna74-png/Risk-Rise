'use strict';
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { query } = require('../config/database');

/**
 * Issue the application JWT. Every sign-in path — password, Google —
 * uses this one function, so all sessions are identical downstream.
 *
 * `tv` carries the account's token_version. Resetting a password increments it,
 * which immediately invalidates every token issued before the reset.
 */
function sign(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, tv: user.token_version || 0 },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN, issuer: 'risk-and-rise' }
  );
}

function readToken(req) {
  const header = req.get('authorization') || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  if (req.cookies && req.cookies.rr_token) return req.cookies.rr_token;
  return null;
}

/** Hard gate: 401 when no valid, unexpired token for an existing user. */
async function requireAuth(req, res, next) {
  try {
    const token = readToken(req);
    if (!token) throw ApiError.unauthorized('You need to sign in to do that.');

    let payload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET, { issuer: 'risk-and-rise' });
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw ApiError.unauthorized('Your session has expired. Please sign in again.', 'TOKEN_EXPIRED');
      }
      throw ApiError.unauthorized('Your session is not valid. Please sign in again.', 'TOKEN_INVALID');
    }

    const { rows } = await query(
      `SELECT id, name, email, is_demo, created_at, auth_provider, email_verified, token_version
         FROM users WHERE id = $1`, [payload.sub]
    );
    if (!rows.length) throw ApiError.unauthorized('This account no longer exists.');

    // A password reset bumps token_version, retiring every earlier session.
    if ((payload.tv || 0) !== rows[0].token_version) {
      throw ApiError.unauthorized(
        'Your password was changed, so this session has ended. Please sign in again.', 'TOKEN_REVOKED');
    }

    req.user = rows[0];
    next();
  } catch (err) { next(err); }
}

/** Soft gate: attaches req.user when a token is present, never fails. */
async function optionalAuth(req, res, next) {
  const token = readToken(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { issuer: 'risk-and-rise' });
    const { rows } = await query(
      'SELECT id, name, email, is_demo, token_version FROM users WHERE id = $1', [payload.sub]);
    if (rows.length && (payload.tv || 0) === rows[0].token_version) req.user = rows[0];
  } catch (_) { /* ignore — anonymous request */ }
  next();
}

module.exports = { sign, requireAuth, optionalAuth };
