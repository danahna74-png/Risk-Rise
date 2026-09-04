'use strict';
const rateLimit = require('express-rate-limit');

const json = (code, message) => (req, res) =>
  res.status(429).json({ error: { code, message } });

/** Generous global cap — protects against runaway clients. */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: json('RATE_LIMITED', 'Too many requests. Please slow down and try again in a minute.')
});

/** Tight cap on credential endpoints — slows down brute-force attempts. */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: json('RATE_LIMITED', 'Too many sign-in attempts. Please wait a few minutes and try again.')
});

/** The AI Coach calls an external API — keep per-user usage sane. */
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: req => (req.user ? `u${req.user.id}` : req.ip),
  handler: json('RATE_LIMITED', 'You are asking the coach very quickly — please wait a moment.')
});

/**
 * Password reset request. Deliberately strict: this endpoint sends email, and
 * an unthrottled version is both a spam relay and a token-generation oracle.
 * Keyed on IP + the submitted address so one attacker cannot lock out a victim
 * by hammering their address from elsewhere.
 */
const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: req => `${req.ip}|${String((req.body && req.body.email) || '').toLowerCase()}`,
  handler: json('RATE_LIMITED',
    'Too many password reset requests. Please wait a while before trying again.')
});

/** Reset redemption — throttles brute-forcing of the 256-bit token. */
const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: json('RATE_LIMITED', 'Too many attempts. Please request a new reset link.')
});

/** Federated sign-in. Each call verifies a token against the provider's JWKS. */
const oauthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: json('RATE_LIMITED', 'Too many sign-in attempts. Please wait a few minutes and try again.')
});

/** Trading endpoints. */
const tradeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: req => (req.user ? `u${req.user.id}` : req.ip),
  handler: json('RATE_LIMITED', 'Too many orders in a short time. Please slow down.')
});

module.exports = {
  apiLimiter, authLimiter, aiLimiter, tradeLimiter,
  forgotPasswordLimiter, resetPasswordLimiter, oauthLimiter
};
