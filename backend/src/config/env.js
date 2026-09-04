'use strict';
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

function num(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }
function bool(v, d) { if (v === undefined || v === '') return d; return String(v).toLowerCase() === 'true'; }

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: num(process.env.PORT, 4000),

  DATABASE_URL: process.env.DATABASE_URL || 'postgres://riskrise:riskrise@localhost:5432/riskandrise',
  DATABASE_SSL: bool(process.env.DATABASE_SSL, false),

  JWT_SECRET: process.env.JWT_SECRET || '',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',

  AI_API_KEY: process.env.AI_API_KEY || '',
  AI_API_URL: process.env.AI_API_URL || 'https://api.anthropic.com/v1/messages',
  AI_MODEL: process.env.AI_MODEL || 'claude-sonnet-4-5',
  AI_PROVIDER: (process.env.AI_PROVIDER || 'anthropic').toLowerCase(),
  AI_TIMEOUT_MS: num(process.env.AI_TIMEOUT_MS, 20000),

  CORS_ORIGIN: (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3000')
    .split(',').map(s => s.trim()).filter(Boolean),

  SIM_TICK_SECONDS: num(process.env.SIM_TICK_SECONDS, 20),
  SIM_EVENT_CHANCE: num(process.env.SIM_EVENT_CHANCE, 0.22),
  STARTING_VIRTUAL_BALANCE: num(process.env.STARTING_VIRTUAL_BALANCE, 100000),

  /* ---------------------- Sign in with Google ----------------------
     GOOGLE_CLIENT_ID is public (it ships to the browser). There is no
     client secret here: we verify the ID token the browser receives,
     we never exchange an authorization code. */
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_ISSUERS: (process.env.GOOGLE_ISSUERS || 'https://accounts.google.com,accounts.google.com')
    .split(',').map(s => s.trim()).filter(Boolean),
  GOOGLE_JWKS_URL: process.env.GOOGLE_JWKS_URL || 'https://www.googleapis.com/oauth2/v3/certs',

  OAUTH_TIMEOUT_MS: num(process.env.OAUTH_TIMEOUT_MS, 8000),

  /* ------------------------- password reset ------------------------ */
  // where the emailed link points; must be a page this app serves
  APP_URL: (process.env.APP_URL || `http://localhost:${num(process.env.PORT, 4000)}`).replace(/\/$/, ''),
  RESET_TOKEN_TTL_MINUTES: num(process.env.RESET_TOKEN_TTL_MINUTES, 60),

  /* ------------------------------ SMTP ----------------------------- */
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: num(process.env.SMTP_PORT, 587),
  SMTP_SECURE: bool(process.env.SMTP_SECURE, false),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_TLS_REJECT_UNAUTHORIZED: bool(process.env.SMTP_TLS_REJECT_UNAUTHORIZED, true),
  MAIL_FROM: process.env.MAIL_FROM || 'Risk & Rise <no-reply@riskandrise.app>'
};

env.GOOGLE_ENABLED = !!env.GOOGLE_CLIENT_ID;
env.SMTP_ENABLED = !!env.SMTP_HOST;

if (!env.JWT_SECRET) {
  if (env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production. Refusing to start with an insecure default.');
  }
  env.JWT_SECRET = 'risk-and-rise-dev-secret-do-not-use-in-production';
  // eslint-disable-next-line no-console
  console.warn('[config] JWT_SECRET is not set — using a development-only fallback.');
}

module.exports = env;
