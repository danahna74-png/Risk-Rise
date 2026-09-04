'use strict';
const app = require('./app');
const env = require('./config/env');
const { pool, healthcheck, query } = require('./config/database');
const marketSim = require('./services/marketSimulationService');
const mail = require('./services/mailService');
const authService = require('./services/authService');

/**
 * Startup preflight.
 *
 * Confirms the database the server is actually connected to contains the
 * reference data the app needs. Without this, a half-seeded (or wrong)
 * database only shows up later as an obscure runtime error — for example the
 * market simulation failing every tick because no event templates exist.
 */
async function verifyReferenceData() {
  const checks = [
    ['assessment questions', 'SELECT count(*)::int n FROM assessment_questions WHERE is_active'],
    ['lessons', 'SELECT count(*)::int n FROM lessons WHERE is_active'],
    ['assets', 'SELECT count(*)::int n FROM assets WHERE is_active'],
    ['market event templates', 'SELECT count(*)::int n FROM market_events WHERE is_template'],
    ['historical crises', 'SELECT count(*)::int n FROM crises WHERE is_active'],
    ['AI scenarios', 'SELECT count(*)::int n FROM scenarios WHERE is_active'],
    ['achievements', 'SELECT count(*)::int n FROM achievements'],
    ['rewards', 'SELECT count(*)::int n FROM rewards']
  ];

  const empty = [];
  const summary = [];
  for (const [label, sql] of checks) {
    let n = 0;
    try { n = (await query(sql)).rows[0].n; } catch (err) { n = -1; }
    summary.push(`${label}=${n < 0 ? 'ERR' : n}`);
    if (n <= 0) empty.push(label);
  }

  // eslint-disable-next-line no-console
  console.log('[db] reference data: ' + summary.join(' · '));

  if (empty.length) {
    const db = env.DATABASE_URL.replace(/:\/\/[^@]*@/, '://***@');
    // eslint-disable-next-line no-console
    console.warn(
      '\n[db] ⚠ MISSING REFERENCE DATA: ' + empty.join(', ') +
      `\n     Connected to: ${db}` +
      '\n     The API will return empty lists for these and parts of the app will look broken.' +
      '\n     Fix: cd backend && npm run seed   (make sure DATABASE_URL points at the database you seeded)\n'
    );
  }
}

async function start() {
  try {
    await healthcheck();
    // eslint-disable-next-line no-console
    console.log('[db] connected to PostgreSQL');
    await verifyReferenceData();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[db] could not connect:', err.message);
    console.error('     Check DATABASE_URL in backend/.env and that PostgreSQL is running.');
    process.exit(1);
  }

  marketSim.start();

  const server = app.listen(env.PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`[api] Risk & Rise backend listening on http://localhost:${env.PORT}`);
    console.log(`[api] health: http://localhost:${env.PORT}/health   docs: http://localhost:${env.PORT}/api/docs`);
    console.log(`[api] frontend served from the same origin: http://localhost:${env.PORT}`);
    console.log(`[cors] browser origins allowed: ${env.CORS_ORIGIN.join(', ') || '(none)'}`);
    console.log('[cors] a frontend opened from any OTHER origin (Live Server :5500, file://) will be blocked —');
    console.log('       add that origin to CORS_ORIGIN in backend/.env, or just open the app on the URL above.');
    console.log(`[ai ] coach mode: ${env.AI_API_KEY ? 'live AI provider' : 'educational fallback (no AI_API_KEY set)'}`);
    console.log(`[auth] google sign-in: ${env.GOOGLE_ENABLED ? 'enabled (' + env.GOOGLE_CLIENT_ID.slice(0, 24) + '…)' : 'disabled — set GOOGLE_CLIENT_ID'}`);
    console.log(`[auth] reset links   : ${env.APP_URL}/?reset_token=…  (valid ${env.RESET_TOKEN_TTL_MINUTES} min)`);

    mail.verifyConnection().then(r => {
      if (r.ok) {
        console.log(`[mail] SMTP ready at ${env.SMTP_HOST}:${env.SMTP_PORT} — password reset emails will be sent`);
      } else if (r.mode === 'smtp') {
        console.warn(`[mail] ⚠ SMTP configured but not reachable: ${r.reason}`);
        console.warn('       Password reset emails will FAIL. Check SMTP_HOST/PORT/USER/PASS in backend/.env');
      } else {
        console.warn('[mail] ⚠ no SMTP configured (SMTP_HOST empty). Reset emails are NOT sent;');
        console.warn('       in development the reset link is printed here and returned as dev_reset_link.');
      }
    }).catch(() => {});

    // drop expired reset tokens hourly
    const purge = setInterval(() => {
      authService.purgeExpiredResetTokens()
        .then(n => { if (n) console.log(`[auth] purged ${n} expired password reset token(s)`); })
        .catch(() => {});
    }, 60 * 60 * 1000);
    if (purge.unref) purge.unref();
  });

  const shutdown = signal => {
    // eslint-disable-next-line no-console
    console.log(`\n[api] ${signal} received — shutting down…`);
    marketSim.stop();
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
