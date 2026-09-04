'use strict';
const bcrypt = require('bcryptjs');
const userModel = require('../models/userModel');
const { sign } = require('../middleware/auth');
const ApiError = require('../utils/ApiError');
const v = require('../utils/validate');
const { withTransaction } = require('../config/database');
const gamification = require('../services/gamificationService');
const oauth = require('../services/oauthService');
const authService = require('../services/authService');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const clientIp = req => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || '';
const clientUa = req => req.get('user-agent') || '';

const register = asyncH(async (req, res) => {
  const email = v.email(req.body.email);
  const password = v.password(req.body.password);
  const name = v.str(req.body.name || email.split('@')[0], 'Name', { min: 2, max: 120 });
  const language = v.lang(req.body.preferred_language);
  const experience = req.body.investment_experience
    ? v.oneOf(req.body.investment_experience, ['beginner', 'intermediate', 'advanced'], 'Investment experience')
    : 'beginner';
  const goal = req.body.financial_goal
    ? v.str(req.body.financial_goal, 'Financial goal', { max: 40 })
    : 'learn_investing';

  const existing = await userModel.findByEmail(email);
  if (existing) {
    throw ApiError.conflict('An account with this email already exists. Try signing in.', 'EMAIL_TAKEN');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await withTransaction(client =>
    userModel.create({ name, email, passwordHash, language, experience, goal }, client));

  await userModel.markLogin(user.id);
  await userModel.touchStreak(user.id);
  const profile = await userModel.getProfile(user.id);
  const token = sign(user);

  res.status(201).json({ token, user: publicUser(user), profile: publicProfile(profile) });
});

const login = asyncH(async (req, res) => {
  const email = v.email(req.body.email);
  const password = String(req.body.password || '');

  const user = await userModel.findByEmail(email);
  // Same message for "no account" and "wrong password" would be safest, but the
  // original UX distinguishes them; keep it friendly while not confirming
  // password validity for unknown accounts.
  if (!user) throw ApiError.unauthorized('No account found for this email. Create one instead.', 'NO_ACCOUNT');

  // An account created through Google has no password to compare against.
  if (!user.password_hash) {
    throw ApiError.unauthorized(
      'This account signs in with Google. Use the “Continue with Google” button, '
      + 'or use “Forgot Password?” to set a password.',
      'USE_OAUTH_PROVIDER');
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) throw ApiError.unauthorized('Incorrect password. Please try again.', 'BAD_PASSWORD');

  await userModel.markLogin(user.id);
  await userModel.touchStreak(user.id);
  await gamification.evaluateAchievements(user.id).catch(() => {});
  const profile = await userModel.getProfile(user.id);
  const token = sign(user);

  res.json({ token, user: publicUser(user), profile: publicProfile(profile) });
});

const logout = asyncH(async (req, res) => {
  // Stateless JWT: the client discards the token. Endpoint exists so the
  // frontend has a single, explicit sign-out call and we can log it.
  res.json({ ok: true, message: 'Signed out. Discard the token on the client.' });
});

const me = asyncH(async (req, res) => {
  const profile = await userModel.getProfile(req.user.id);
  if (!profile) throw ApiError.notFound('Profile not found.');
  res.json({ user: publicUser(req.user), profile: publicProfile(profile) });
});

/* ==========================================================================
   FEDERATED SIGN-IN — Google
   The browser gets an ID token from Google and posts it here. The token is
   verified server-side (signature against Google's JWKS, issuer, audience,
   expiry, nonce) before any account is touched. On success the SAME JWT the
   rest of the app uses is issued.
   ========================================================================== */

async function federatedSignIn(req, res, identity) {
  const { user, created, linked } = await authService.findOrCreateFederatedUser(identity);

  await userModel.markLogin(user.id);
  await userModel.touchStreak(user.id);
  await gamification.evaluateAchievements(user.id).catch(() => {});

  const profile = await userModel.getProfile(user.id);
  const token = sign(user);

  res.status(created ? 201 : 200).json({
    token,
    user: publicUser(user),
    profile: publicProfile(profile),
    provider: identity.provider,
    account_created: created,
    account_linked: linked
  });
}

/** POST /api/auth/google  { credential | id_token, nonce? } */
const google = asyncH(async (req, res) => {
  const credential = req.body.credential || req.body.id_token || req.body.token;
  const nonce = req.body.nonce ? v.str(req.body.nonce, 'nonce', { max: 128 }) : null;
  const identity = await oauth.verifyGoogle(credential, { nonce });
  await federatedSignIn(req, res, identity);
});

/** GET /api/auth/providers — what the sign-in screen should offer. Public values only. */
const providers = asyncH(async (req, res) => {
  res.json(oauth.publicConfig());
});

/* ==========================================================================
   PASSWORD RESET
   ========================================================================== */

/**
 * POST /api/auth/forgot-password  { email, lang? }
 * Always answers identically, whether or not the address has an account, so it
 * cannot be used to enumerate users.
 */
const forgotPassword = asyncH(async (req, res) => {
  const email = v.email(req.body.email);
  const lang = v.lang(req.body.lang, 'en');

  const result = await authService.requestPasswordReset({
    email, lang, ip: clientIp(req), userAgent: clientUa(req)
  });

  const message = lang === 'ar'
    ? 'إذا كان هناك حساب بهذا البريد، فقد أرسلنا إليه رابط إعادة تعيين كلمة المرور. تحقّق من بريدك (ومجلد الرسائل غير المرغوبة).'
    : 'If an account exists for that email, we have sent it a password reset link. Check your inbox — and your spam folder.';

  const body = { ok: true, message };
  // development convenience only; never present when SMTP is configured
  if (result.dev_reset_link) body.dev_reset_link = result.dev_reset_link;
  res.json(body);
});

/** GET /api/auth/reset-password?token=… — is this link still usable? */
const checkResetToken = asyncH(async (req, res) => {
  const token = String(req.query.token || '');
  const result = await authService.checkResetToken(token);
  // A uniform 200 keeps this from being an oracle for token guessing; the body
  // says only whether the link works.
  res.json({ valid: result.valid, reason: result.valid ? null : result.reason });
});

/**
 * POST /api/auth/reset-password  { token, password, lang? }
 * Single-use: the token is cleared in the same transaction that stores the new
 * bcrypt hash, and token_version is bumped so older JWTs stop working.
 */
const resetPassword = asyncH(async (req, res) => {
  const token = v.str(req.body.token, 'Reset token', { min: 64, max: 64 });
  const password = v.password(req.body.password);
  const lang = v.lang(req.body.lang, 'en');

  if (req.body.confirm_password !== undefined && req.body.confirm_password !== password) {
    throw ApiError.badRequest('Passwords do not match.', 'PASSWORD_MISMATCH');
  }

  const { user } = await authService.resetPassword({
    token, password, lang, ip: clientIp(req), userAgent: clientUa(req)
  });

  // Sign the user straight in with a fresh token carrying the new token_version.
  await userModel.touchStreak(user.id);
  const profile = await userModel.getProfile(user.id);

  res.json({
    ok: true,
    message: lang === 'ar'
      ? 'تم تحديث كلمة المرور وتسجيل دخولك.'
      : 'Your password has been updated and you are signed in.',
    token: sign(user),
    user: publicUser(user),
    profile: publicProfile(profile)
  });
});

function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    is_demo: !!u.is_demo,
    created_at: u.created_at,
    auth_provider: u.auth_provider || 'password',
    email_verified: !!u.email_verified,
    avatar_url: u.avatar_url || null
  };
}

function publicProfile(p) {
  return {
    user_id: p.user_id,
    name: p.name,
    email: p.email,
    risk_level: p.risk_level,
    investment_experience: p.investment_experience,
    financial_goal: p.financial_goal,
    preferred_language: p.preferred_language,
    auth_provider: p.auth_provider || 'password',
    email_verified: !!p.email_verified,
    has_password: p.has_password !== false,
    avatar_url: p.avatar_url || null,
    xp: p.xp,
    coins: p.coins,
    streak: p.streak,
    streak_last_day: p.streak_last_day,
    virtual_balance: Number(p.virtual_balance),
    starting_balance: Number(p.starting_balance),
    decisions: p.decisions
  };
}

module.exports = {
  register, login, logout, me,
  google, providers,
  forgotPassword, checkResetToken, resetPassword,
  publicUser, publicProfile
};
