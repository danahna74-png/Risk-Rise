'use strict';
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const env = require('./config/env');
const { healthcheck } = require('./config/database');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { apiLimiter } = require('./middleware/rateLimit');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers. CSP is disabled for the served static frontend because the
// prototype legitimately uses inline handlers; every other protection stays on.
//
// crossOriginOpenerPolicy is relaxed from Helmet's default `same-origin` to
// `same-origin-allow-popups`. Google Identity Services' renderButton() /
// prompt() open a real popup window at accounts.google.com to complete
// sign-in (the intermediate accounts.google.com/gsi/transform page). A COOP
// value of `same-origin` puts that popup in a different browsing context
// group, which severs the window reference GSI relies on to hand the
// credential back to this page — the popup opens, loads gsi/transform, and
// then just sits there forever with nothing rendered. `same-origin-allow-popups`
// keeps the isolation this app gets for its own same-origin windows while
// explicitly permitting that relationship with popups it opens itself.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
}));

/**
 * CORS. Allowed origins come from CORS_ORIGIN; requests with no Origin header
 * (curl, server-to-server) and same-origin browser requests — which DO send an
 * Origin header on POST/PUT — are always permitted.
 */
app.use(cors((req, cb) => {
  const origin = req.headers.origin;
  const host = req.headers.host;
  const sameOrigin = !!origin && !!host &&
    (origin === `http://${host}` || origin === `https://${host}`);
  const allowed = !origin || sameOrigin ||
    env.CORS_ORIGIN.includes('*') || env.CORS_ORIGIN.includes(origin);

  if (!allowed) {
    // Say exactly which origin was rejected. The browser only reports a generic
    // "blocked by CORS policy", so without this line the cause is invisible.
    // eslint-disable-next-line no-console
    console.warn(
      `[cors] BLOCKED origin "${origin}" on ${req.method} ${req.originalUrl || req.url}. ` +
      `Allowed: ${env.CORS_ORIGIN.join(', ') || '(none)'}. ` +
      'Add it to CORS_ORIGIN in backend/.env and restart, or serve the frontend from the API origin.'
    );
  }

  cb(allowed ? null : new Error('Origin not allowed by CORS'), {
    origin: allowed ? (origin || true) : false,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  });
}));

app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: false, limit: '256kb' }));

app.get('/health', async (req, res) => {
  let db = false;
  try { db = await healthcheck(); } catch (_) { db = false; }
  res.status(db ? 200 : 503).json({
    status: db ? 'ok' : 'degraded',
    database: db ? 'connected' : 'unavailable',
    ai_configured: !!env.AI_API_KEY,
    uptime_seconds: Math.round(process.uptime()),
    time: new Date().toISOString()
  });
});

app.use('/api', apiLimiter, routes);

// API documentation (served as static files from /docs)
app.use('/api/docs', express.static(path.join(__dirname, '..', '..', 'docs')));

// Optionally serve the built frontend from the same origin (handy for demos).
const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend');
app.use(express.static(FRONTEND_DIR, { extensions: ['html'] }));
app.get(/^\/(?!api|health).*/, (req, res, next) => {
  res.sendFile(path.join(FRONTEND_DIR, 'index.html'), err => (err ? next() : undefined));
});

app.use(notFound);
app.use(errorHandler);

module.exports = app;
