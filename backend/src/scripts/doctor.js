'use strict';
/**
 * Risk & Rise — environment doctor.
 *
 *   npm run doctor
 *
 * Answers the question "why does the backend look fine but the app not work?"
 * by checking, in one place: the database it is ACTUALLY connected to, the
 * reference data in it, and the CORS origins the browser is allowed to use.
 */
const env = require('../config/env');
const { pool, query } = require('../config/database');

const G = s => `\x1b[32m${s}\x1b[0m`;
const R = s => `\x1b[31m${s}\x1b[0m`;
const Y = s => `\x1b[33m${s}\x1b[0m`;
const B = s => `\x1b[1m${s}\x1b[0m`;

const problems = [];

async function main() {
  console.log(B('\nRisk & Rise — environment doctor\n' + '='.repeat(60)));

  /* ---------------------------------------------------------- database -- */
  console.log(B('\nDatabase'));
  const safeUrl = env.DATABASE_URL.replace(/:\/\/[^@]*@/, '://***@');
  console.log('  DATABASE_URL       : ' + safeUrl);
  try {
    const info = await query(
      'SELECT current_database() db, current_user usr, inet_server_port() port, version() v');
    const r = info.rows[0];
    console.log('  connected to       : ' + G(r.db) + ' as ' + r.usr + ' on port ' + r.port);
    console.log('  server version     : ' + r.v.split(',')[0]);
  } catch (err) {
    console.log('  ' + R('CANNOT CONNECT: ' + err.message));
    problems.push('The backend cannot connect to PostgreSQL. Check DATABASE_URL and that the server is running.');
    return;
  }

  /* ------------------------------------------------------------ schema -- */
  console.log(B('\nSchema'));
  const { rows: tables } = await query(
    "SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'");
  console.log('  tables in public   : ' + tables[0].n);
  if (tables[0].n < 25) {
    console.log('  ' + R('schema looks incomplete'));
    problems.push('Schema incomplete — run: npm run migrate');
  }

  // schema_migrations can say a migration ran while the columns it adds are
  // physically absent (e.g. a column was manually dropped, or a migration
  // partially failed) — that mismatch is exactly what makes forgot-password
  // return a bare "Something went wrong on our side." with no other symptom,
  // so it is checked directly rather than trusted from the tracking table.
  const { rows: authCols } = await query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='users'
      AND column_name IN ('google_id','apple_id','auth_provider','email_verified',
                           'password_reset_token','password_reset_expires','token_version')`);
  const missingAuthCols = ['google_id','apple_id','auth_provider','email_verified',
    'password_reset_token','password_reset_expires','token_version']
    .filter(c => !authCols.some(r => r.column_name === c));
  if (missingAuthCols.length) {
    console.log('  ' + R('users table is missing: ' + missingAuthCols.join(', ')));
    console.log('  This is what makes Google sign-in and password reset fail with a');
    console.log('  generic "Something went wrong on our side." — run: ' + B('npm run migrate'));
    console.log('  If that reports the migration already applied, the tracking row is out of');
    console.log('  sync with the real schema; run this once and then migrate again:');
    console.log('    ' + B("psql \"$DATABASE_URL\" -c \"DELETE FROM schema_migrations WHERE name='002_auth_providers_and_password_reset.sql'\""));
    problems.push('users table is missing auth columns (' + missingAuthCols.join(', ') + ') — run: npm run migrate');
  } else {
    console.log('  auth columns        : ' + G('present') + ' (google_id, apple_id, auth_provider, password_reset_token, …)');
  }

  /* -------------------------------------------------- reference data --- */
  console.log(B('\nReference data (what the API will serve)'));
  const checks = [
    ['assessment questions', 'SELECT count(*)::int n FROM assessment_questions WHERE is_active', 6,
      'GET /api/assessment/questions will return an empty list and "Start assessment" will have nothing to show.'],
    ['lessons', 'SELECT count(*)::int n FROM lessons WHERE is_active', 13,
      'The learning hub will be empty.'],
    ['assets', 'SELECT count(*)::int n FROM assets WHERE is_active', 9,
      'The market screen will be empty and BUY/SELL will fail.'],
    ['market event templates', 'SELECT count(*)::int n FROM market_events WHERE is_template', 10,
      'No market events will ever be generated (this is what caused "[sim] tick failed" before the guard was added).'],
    ['historical crises', 'SELECT count(*)::int n FROM crises WHERE is_active', 3,
      'Stage 3 will be empty.'],
    ['AI scenarios', 'SELECT count(*)::int n FROM scenarios WHERE is_active', 8,
      'Stage 4 will be empty.'],
    ['achievements', 'SELECT count(*)::int n FROM achievements', 8, 'No badges will unlock.'],
    ['rewards', 'SELECT count(*)::int n FROM rewards', 10, 'The rewards screen will be empty.'],
    ['sample teams', 'SELECT count(*)::int n FROM teams WHERE is_sample', 4, 'The leaderboard will be empty.']
  ];

  for (const [label, sql, expected, consequence] of checks) {
    let n = -1;
    try { n = (await query(sql)).rows[0].n; } catch (e) { /* table missing */ }
    const pad = label.padEnd(23);
    if (n < 0) {
      console.log('  ' + pad + ': ' + R('TABLE MISSING'));
      problems.push(`${label}: table missing — run: npm run migrate`);
    } else if (n === 0) {
      console.log('  ' + pad + ': ' + R('0') + `  (expected ~${expected})  ${consequence}`);
      problems.push(`${label}: 0 rows — run: npm run seed`);
    } else if (n < expected) {
      console.log('  ' + pad + ': ' + Y(String(n)) + `  (expected ~${expected})`);
    } else {
      console.log('  ' + pad + ': ' + G(String(n)));
    }
  }

  /* ---------------------------------------------------- market events -- */
  const { rows: me } = await query(
    'SELECT count(*)::int total, count(*) FILTER (WHERE is_template)::int templates FROM market_events');
  if (me[0].total > 0 && me[0].templates === 0) {
    console.log('\n  ' + R(`market_events has ${me[0].total} rows but NONE has is_template = true.`));
    console.log('  Repair with: ' + B('npm run seed') + '  (re-seeding now restores is_template)');
    problems.push('market_events rows exist but is_template is false on all of them — run: npm run seed');
  }

  /* -------------------------------------------------------------- CORS -- */
  console.log(B('\nBrowser access (CORS)'));
  console.log('  API will listen on : http://localhost:' + env.PORT);
  console.log('  frontend served at : http://localhost:' + env.PORT + '   (same origin — always works)');
  console.log('  CORS_ORIGIN allows : ' + (env.CORS_ORIGIN.join(', ') || R('(none)')));
  console.log('  ' + Y('If you open the frontend from any other origin (VS Code Live Server, file://,'));
  console.log('  ' + Y('python -m http.server), that exact origin must appear above or every API'));
  console.log('  ' + Y('call is blocked — while curl still works, because curl sends no Origin header.'));

  /* ------------------------------------------------------ auth methods -- */
  console.log(B('\nSign-in methods'));
  console.log('  email + password   : ' + G('always available'));
  console.log('  Google             : ' + (env.GOOGLE_ENABLED
    ? G('enabled (' + env.GOOGLE_CLIENT_ID.slice(0, 30) + '…)')
    : Y('disabled — set GOOGLE_CLIENT_ID (see docs/AUTH_SETUP.md)')));

  const { rows: byProvider } = await query(
    "SELECT auth_provider, count(*)::int n FROM users GROUP BY auth_provider ORDER BY 1");
  console.log('  accounts by provider: ' + (byProvider.map(r => `${r.auth_provider}=${r.n}`).join(' · ') || 'none yet'));

  console.log(B('\nPassword reset'));
  console.log('  reset links point to: ' + env.APP_URL + '/?reset_token=…');
  console.log('  token lifetime      : ' + env.RESET_TOKEN_TTL_MINUTES + ' minutes, single use');
  if (env.SMTP_ENABLED) {
    const mail = require('../services/mailService');
    const v = await mail.verifyConnection();
    console.log('  SMTP                : ' + (v.ok
      ? G(`reachable at ${env.SMTP_HOST}:${env.SMTP_PORT}`)
      : R(`configured but NOT reachable — ${v.reason}`)));
    if (!v.ok) problems.push('SMTP is configured but unreachable — password reset emails will fail.');
  } else {
    console.log('  SMTP                : ' + Y('not configured — reset emails are not sent'));
    console.log('    ' + Y('development: the link is logged and returned as dev_reset_link'));
    console.log('    ' + Y('production : the server refuses to send rather than dropping resets'));
    if (env.NODE_ENV === 'production') problems.push('SMTP_HOST is unset in production — password reset cannot work.');
  }
  const { rows: live } = await query(
    'SELECT count(*)::int n FROM users WHERE password_reset_token IS NOT NULL AND password_reset_expires > now()');
  console.log('  live reset tokens   : ' + live[0].n);

  /* ---------------------------------------------------------- AI coach -- */
  console.log(B('\nAI Coach'));
  console.log('  AI_API_KEY set     : ' + (env.AI_API_KEY ? G('yes — live provider') : Y('no — educational fallback (app still works)')));

  /* ------------------------------------------------------------ verdict - */
  console.log(B('\n' + '='.repeat(60)));
  if (!problems.length) {
    console.log(G('No problems found. Start the backend with `npm start` and open http://localhost:' + env.PORT));
  } else {
    console.log(R(`${problems.length} problem(s) found:`));
    problems.forEach((p, i) => console.log('  ' + (i + 1) + '. ' + p));
  }
  console.log('');
}

main()
  .then(() => pool.end())
  .catch(err => { console.error(R('[doctor] failed: ' + err.message)); pool.end(); process.exit(1); });
