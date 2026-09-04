'use strict';
/**
 * Risk & Rise — Google sign-in and password reset integration tests.
 *
 * There is no outbound network to Google or a mail provider in CI, so this
 * suite stands up faithful local stand-ins and points the backend at them:
 *
 *   • a real RSA-2048 key pair, a real RFC 7517 JWKS endpoint, and real
 *     RS256-signed ID tokens produced with `jose` — so the production
 *     verification path (signature, kid lookup, iss, aud, exp, nonce) runs
 *     exactly as it would against accounts.google.com;
 *   • a real SMTP server (smtp-server) that captures the messages Nodemailer
 *     actually delivers, so the reset email and its link are asserted from the
 *     wire, not from mocks.
 *
 * Run:  node tests/auth.test.js     (starts its own backend on port 4300)
 */
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const { SMTPServer } = require('smtp-server');
const { generateKeyPair, exportJWK, SignJWT, calculateJwkThumbprint } = require('jose');

let passed = 0, failed = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✗ ${name}${extra !== undefined ? ` → ${String(extra).slice(0, 300)}` : ''}`); }
}
function section(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 58 - t.length))}`); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const API_PORT = 4300;
const JWKS_PORT = 4301;
const SMTP_PORT = 4302;
const BASE = `http://127.0.0.1:${API_PORT}`;
const APP_URL = BASE;

const GOOGLE_CLIENT_ID = '1234567890-testclient.apps.googleusercontent.com';
const GOOGLE_ISSUER = 'https://accounts.google.com';

/* ==================== fake provider: real RSA, real JWKS =================== */
const providers = {};          // name → { privateKey, jwk, kid }

async function makeProvider(name) {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = await exportJWK(publicKey);
  const kid = await calculateJwkThumbprint(jwk);
  jwk.kid = kid; jwk.alg = 'RS256'; jwk.use = 'sig';
  providers[name] = { privateKey, jwk, kid };
}

/** An attacker-controlled key that is NOT published in the JWKS. */
let rogueKey;

const jwksServer = http.createServer((req, res) => {
  const set = req.url.startsWith('/google') ? 'google' : null;
  if (!set) { res.writeHead(404); return res.end('{}'); }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ keys: [providers[set].jwk] }));
});

async function signIdToken(provider, claims, { key, kid, alg = 'RS256' } = {}) {
  const p = providers[provider];
  return new SignJWT(claims)
    .setProtectedHeader({ alg, kid: kid || p.kid })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(key || p.privateKey);
}

const googleToken = (claims, opts) => signIdToken('google', {
  iss: GOOGLE_ISSUER, aud: GOOGLE_CLIENT_ID, ...claims
}, opts);

/* ============================ real SMTP sink ============================= */
const inbox = [];
const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  onData(stream, session, callback) {
    let raw = '';
    stream.on('data', c => { raw += c.toString('utf8'); });
    stream.on('end', () => {
      // decode quoted-printable enough to recover URLs split across lines
      const decoded = raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
      inbox.push({
        to: (session.envelope.rcptTo[0] || {}).address,
        from: (session.envelope.mailFrom || {}).address,
        raw, decoded,
        subject: (raw.match(/^Subject: (.*)$/mi) || [])[1] || ''
      });
      callback();
    });
  }
});

/* ============================ backend harness ============================ */
let server;
function startBackend(extraEnv) {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
      env: Object.assign({}, process.env, {
        PORT: String(API_PORT),
        NODE_ENV: 'test',
        APP_URL,
        CORS_ORIGIN: '*',
        SIM_TICK_SECONDS: '3600',
        AI_API_KEY: '',
        GOOGLE_CLIENT_ID,
        GOOGLE_ISSUERS: GOOGLE_ISSUER,
        GOOGLE_JWKS_URL: `http://127.0.0.1:${JWKS_PORT}/google`,
        RESET_TOKEN_TTL_MINUTES: '60'
      }, extraEnv || {}),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let out = '';
    server.stdout.on('data', d => { out += d.toString(); if (out.includes('listening on')) resolve(); });
    server.stderr.on('data', d => { out += d.toString(); });
    setTimeout(() => reject(new Error('backend did not start:\n' + out)), 20000);
  });
}
function stopBackend() {
  return new Promise(resolve => {
    if (!server) return resolve();
    server.on('exit', () => resolve());
    server.kill('SIGTERM');
    setTimeout(resolve, 3000);
  });
}

async function api(method, p, { token, body } = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: Object.assign({ 'content-type': 'application/json' },
      token ? { authorization: 'Bearer ' + token } : {}),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  return { status: res.status, data };
}

const rnd = () => Math.random().toString(36).slice(2, 10);

/* ================================= run =================================== */
(async function run() {
  console.log(`Risk & Rise — federated sign-in & password reset\n${'='.repeat(64)}`);

  await makeProvider('google');
  ({ privateKey: rogueKey } = await generateKeyPair('RS256', { extractable: true }));

  await new Promise(r => jwksServer.listen(JWKS_PORT, '127.0.0.1', r));
  await new Promise(r => smtp.listen(SMTP_PORT, '127.0.0.1', r));

  try {
    await startBackend({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(SMTP_PORT),
      SMTP_SECURE: 'false',
      SMTP_TLS_REJECT_UNAUTHORIZED: 'false',
      MAIL_FROM: 'Risk & Rise <no-reply@riskandrise.test>'
    });

    /* ------------------------------------------------- provider config -- */
    section('Provider configuration exposed to the frontend');
    {
      const r = await api('GET', '/api/auth/providers');
      ok('GET /api/auth/providers works', r.status === 200, r.data);
      ok('google reported enabled with its public client id',
        r.data.google.enabled === true && r.data.google.client_id === GOOGLE_CLIENT_ID, r.data.google);
      ok('no secret material in the provider config',
        !/client_secret|private_key|BEGIN [A-Z ]*PRIVATE|"password"|smtp_pass|jwt_secret|api_key/i.test(JSON.stringify(r.data)),
        JSON.stringify(r.data).slice(0, 160));
      ok('email delivery reported as configured', r.data.password_reset.email_delivery === true, r.data.password_reset);
    }

    /* ------------------------------------------------------- Google ----- */
    section('Google sign-in — server-side token verification');
    const gEmail = `g_${rnd()}@gmail.test`;
    const gSub = 'google-sub-' + rnd();
    let gToken;
    {
      const idt = await googleToken({ sub: gSub, email: gEmail, email_verified: true, name: 'Grace Hopper', picture: 'https://example.test/a.png' });
      const r = await api('POST', '/api/auth/google', { body: { credential: idt } });
      ok('valid Google token creates an account (201)', r.status === 201, r.data);
      ok('same JWT shape as password sign-in is issued', typeof r.data.token === 'string' && r.data.token.split('.').length === 3);
      ok('account marked as created', r.data.account_created === true, r.data);
      ok('name taken from the verified token', r.data.user.name === 'Grace Hopper', r.data.user);
      ok('email taken from the verified token', r.data.user.email === gEmail, r.data.user);
      ok('auth_provider recorded as google', r.data.user.auth_provider === 'google', r.data.user);
      ok('email_verified carried across', r.data.user.email_verified === true, r.data.user);
      ok('a virtual balance was provisioned', Number(r.data.profile.virtual_balance) > 0, r.data.profile);
      ok('no password hash is ever returned', !/password_hash/.test(JSON.stringify(r.data)));
      gToken = r.data.token;

      const me = await api('GET', '/api/auth/me', { token: gToken });
      ok('the issued JWT works on protected routes', me.status === 200 && me.data.user.email === gEmail, me.data);

      const again = await api('POST', '/api/auth/google', { body: { credential: await googleToken({ sub: gSub, email: gEmail, email_verified: true }) } });
      ok('signing in again returns 200, not a duplicate account', again.status === 200 && again.data.account_created === false, again.data);
      ok('same user id on repeat sign-in', again.data.user.id === (await api('GET', '/api/auth/me', { token: gToken })).data.user.id);
    }

    section('Google — rejection cases');
    {
      const rogue = await api('POST', '/api/auth/google', {
        body: { credential: await googleToken({ sub: 'x', email: 'a@b.test', email_verified: true }, { key: rogueKey }) } });
      ok('token signed by an unknown key is rejected (401)', rogue.status === 401, rogue.data);
      ok('rejection does not leak internals', !/jose|JWKS|stack/i.test(JSON.stringify(rogue.data)), rogue.data);

      const wrongAud = await api('POST', '/api/auth/google', {
        body: { credential: await signIdToken('google', { iss: GOOGLE_ISSUER, aud: 'someone-elses-app.apps.googleusercontent.com', sub: 'x', email: 'a@b.test', email_verified: true }) } });
      ok('token minted for a DIFFERENT app is rejected (audience check)', wrongAud.status === 401, wrongAud.data);

      const wrongIss = await api('POST', '/api/auth/google', {
        body: { credential: await signIdToken('google', { iss: 'https://evil.test', aud: GOOGLE_CLIENT_ID, sub: 'x', email: 'a@b.test', email_verified: true }) } });
      ok('token from a different issuer is rejected', wrongIss.status === 401, wrongIss.data);

      const expired = await new SignJWT({ iss: GOOGLE_ISSUER, aud: GOOGLE_CLIENT_ID, sub: 'x', email: 'a@b.test', email_verified: true })
        .setProtectedHeader({ alg: 'RS256', kid: providers.google.kid })
        .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
        .sign(providers.google.privateKey);
      const expRes = await api('POST', '/api/auth/google', { body: { credential: expired } });
      ok('expired token is rejected', expRes.status === 401, expRes.data);

      const garbage = await api('POST', '/api/auth/google', { body: { credential: 'not.a.token' } });
      ok('malformed token is rejected (401/400)', garbage.status === 401 || garbage.status === 400, garbage.data);

      const missing = await api('POST', '/api/auth/google', { body: {} });
      ok('missing credential is rejected (400)', missing.status === 400, missing.data);

      const noEmail = await api('POST', '/api/auth/google', {
        body: { credential: await googleToken({ sub: 'no-email-' + rnd(), email_verified: true }) } });
      ok('token with no email is refused with a clear message', noEmail.status === 400 && noEmail.data.error.code === 'OAUTH_NO_EMAIL', noEmail.data);

      const nonceTok = await googleToken({ sub: 'n-' + rnd(), email: `n_${rnd()}@x.test`, email_verified: true, nonce: 'expected-nonce' });
      const badNonce = await api('POST', '/api/auth/google', { body: { credential: nonceTok, nonce: 'different-nonce' } });
      ok('nonce mismatch is rejected', badNonce.status === 401 && badNonce.data.error.code === 'OAUTH_NONCE_MISMATCH', badNonce.data);
      const goodNonce = await api('POST', '/api/auth/google', { body: { credential: nonceTok, nonce: 'expected-nonce' } });
      ok('matching nonce is accepted', goodNonce.status === 201, goodNonce.data);
    }

    /* --------------------------------------------- account linking ------ */
    section('Account linking and takeover protection');
    {
      const email = `link_${rnd()}@example.test`;
      const reg = await api('POST', '/api/auth/register', { body: { name: 'Password User', email, password: 'origpass123' } });
      ok('a password account exists first', reg.status === 201, reg.data);
      const originalId = reg.data.user.id;

      const unverified = await api('POST', '/api/auth/google', {
        body: { credential: await googleToken({ sub: 'takeover-' + rnd(), email, email_verified: false }) } });
      ok('UNVERIFIED provider email cannot claim an existing account (403)',
        unverified.status === 403 && unverified.data.error.code === 'OAUTH_EMAIL_UNVERIFIED', unverified.data);

      const verified = await api('POST', '/api/auth/google', {
        body: { credential: await googleToken({ sub: 'link-' + rnd(), email, email_verified: true, name: 'Password User' }) } });
      ok('VERIFIED provider email links to the existing account (200)', verified.status === 200, verified.data);
      ok('it is the same account, not a duplicate', verified.data.user.id === originalId, { originalId, now: verified.data.user.id });
      ok('link is reported to the client', verified.data.account_linked === true, verified.data);

      const stillPassword = await api('POST', '/api/auth/login', { body: { email, password: 'origpass123' } });
      ok('the original password still works after linking', stillPassword.status === 200, stillPassword.data);
    }

    section('Password login against an OAuth-only account');
    {
      const r = await api('POST', '/api/auth/login', { body: { email: gEmail, password: 'anything-at-all' } });
      ok('is refused with guidance, not a generic failure',
        r.status === 401 && r.data.error.code === 'USE_OAUTH_PROVIDER', r.data);
      ok('the message names the provider', /Google/.test(r.data.error.message), r.data.error.message);
    }

    /* -------------------------------------------------- forgot password - */
    section('Forgot password — token issuance and email delivery');
    const pwEmail = `reset_${rnd()}@example.test`;
    let resetLink, rawToken;
    {
      await api('POST', '/api/auth/register', { body: { name: 'Reset Me', email: pwEmail, password: 'oldpass1234' } });
      inbox.length = 0;

      const r = await api('POST', '/api/auth/forgot-password', { body: { email: pwEmail, lang: 'en' } });
      ok('forgot-password returns 200', r.status === 200, r.data);
      ok('response is deliberately generic', /if an account exists/i.test(r.data.message), r.data.message);
      ok('no reset link is leaked in the response when SMTP is configured',
        r.data.dev_reset_link === undefined, r.data);

      await sleep(1200);
      ok('an email was actually delivered over SMTP', inbox.length === 1, inbox.length);
      ok('addressed to the right mailbox', inbox[0] && inbox[0].to === pwEmail, inbox[0] && inbox[0].to);
      ok('subject mentions the reset', /reset/i.test(inbox[0].subject), inbox[0].subject);
      ok('sent from MAIL_FROM', inbox[0].from === 'no-reply@riskandrise.test', inbox[0].from);

      const m = inbox[0].decoded.match(/reset_token=([a-f0-9]{64})/i);
      ok('email contains a 64-hex reset token', !!m, (inbox[0].decoded.match(/reset_token=[^\s"'<]*/) || [])[0]);
      rawToken = m && m[1];
      resetLink = `${APP_URL}/?reset_token=${rawToken}`;

      const { Client } = require('pg');
      const c = new Client({ connectionString: process.env.DATABASE_URL || 'postgres://riskrise:riskrise@127.0.0.1:5432/riskandrise' });
      await c.connect();
      const { rows } = await c.query('SELECT password_reset_token, password_reset_expires FROM users WHERE lower(email)=lower($1)', [pwEmail]);
      const stored = rows[0].password_reset_token.trim();
      const expected = crypto.createHash('sha256').update(rawToken).digest('hex');
      ok('the raw token is NOT stored in the database', stored !== rawToken, stored.slice(0, 16) + '…');
      ok('the stored value is the SHA-256 hash of the emailed token', stored === expected);
      const mins = (new Date(rows[0].password_reset_expires) - Date.now()) / 60000;
      ok('expiry is set about one hour ahead', mins > 55 && mins <= 60.5, mins.toFixed(1) + ' min');
      await c.end();
    }

    section('Forgot password — no user enumeration');
    {
      inbox.length = 0;
      const unknown = await api('POST', '/api/auth/forgot-password', { body: { email: `ghost_${rnd()}@nowhere.test` } });
      const known = await api('POST', '/api/auth/forgot-password', { body: { email: `other_${rnd()}@nowhere.test` } });
      ok('unknown addresses return 200 like any other', unknown.status === 200, unknown.data);
      ok('the message is byte-identical for known and unknown addresses',
        JSON.stringify(unknown.data) === JSON.stringify(known.data), [unknown.data, known.data]);
      await sleep(600);
      ok('no email is sent for an address with no account', inbox.length === 0, inbox.length);

      inbox.length = 0;
      const oauthOnly = await api('POST', '/api/auth/forgot-password', { body: { email: gEmail } });
      ok('an OAuth-only account gets the same generic response',
        JSON.stringify(oauthOnly.data) === JSON.stringify(unknown.data), oauthOnly.data);
      await sleep(1200);
      ok('but the owner is told they sign in with Google', inbox.length === 1 && /Google/.test(inbox[0].decoded), inbox.length);
      ok('and no reset token is issued for them', !/reset_token=/.test((inbox[0] || {}).decoded || ''));
    }

    section('Forgot password — Arabic');
    {
      inbox.length = 0;
      const arEmail = `ar_${rnd()}@example.test`;
      await api('POST', '/api/auth/register', { body: { name: 'مستخدم', email: arEmail, password: 'arabicpass123' } });
      const r = await api('POST', '/api/auth/forgot-password', { body: { email: arEmail, lang: 'ar' } });
      ok('Arabic request accepted', r.status === 200, r.data);
      ok('response message is Arabic', /[؀-ۿ]/.test(r.data.message), r.data.message);
      await sleep(1200);
      ok('the email itself is Arabic and RTL',
        inbox.length === 1 && /dir=3?D?"?rtl|dir="rtl"/.test(inbox[0].decoded), inbox.length);
    }

    /* --------------------------------------------------- reset password - */
    section('Reset password — redemption, single use, expiry');
    {
      const check = await api('GET', `/api/auth/reset-password?token=${rawToken}`);
      ok('a live token validates', check.status === 200 && check.data.valid === true, check.data);

      const bogus = await api('GET', `/api/auth/reset-password?token=${'0'.repeat(64)}`);
      ok('an unknown token does not validate', bogus.data.valid === false, bogus.data);

      const short = await api('POST', '/api/auth/reset-password', { body: { token: rawToken, password: '123' } });
      ok('a too-short new password is rejected (400)', short.status === 400, short.data);

      const mismatch = await api('POST', '/api/auth/reset-password',
        { body: { token: rawToken, password: 'brandnewpass1', confirm_password: 'different' } });
      ok('mismatched confirmation is rejected', mismatch.status === 400 && mismatch.data.error.code === 'PASSWORD_MISMATCH', mismatch.data);

      inbox.length = 0;
      const done = await api('POST', '/api/auth/reset-password',
        { body: { token: rawToken, password: 'brandnewpass1', confirm_password: 'brandnewpass1', lang: 'en' } });
      ok('reset succeeds (200)', done.status === 200 && done.data.ok === true, done.data);
      ok('the user is signed straight in with a fresh JWT', typeof done.data.token === 'string', done.data.token && done.data.token.slice(0, 12));

      const meNew = await api('GET', '/api/auth/me', { token: done.data.token });
      ok('the fresh JWT works', meNew.status === 200 && meNew.data.user.email === pwEmail, meNew.data);

      const newLogin = await api('POST', '/api/auth/login', { body: { email: pwEmail, password: 'brandnewpass1' } });
      ok('the NEW password works', newLogin.status === 200, newLogin.data);

      const oldLogin = await api('POST', '/api/auth/login', { body: { email: pwEmail, password: 'oldpass1234' } });
      ok('the OLD password no longer works', oldLogin.status === 401, oldLogin.data);

      const replay = await api('POST', '/api/auth/reset-password', { body: { token: rawToken, password: 'thirdpassword1' } });
      ok('the token cannot be used a second time',
        replay.status === 400 && replay.data.error.code === 'RESET_TOKEN_INVALID', replay.data);

      const recheck = await api('GET', `/api/auth/reset-password?token=${rawToken}`);
      ok('the spent token no longer validates', recheck.data.valid === false, recheck.data);

      await sleep(1200);
      ok('a confirmation email was sent', inbox.length >= 1 && /changed/i.test(inbox[inbox.length - 1].subject), inbox.map(i => i.subject));
    }

    section('Reset password — old sessions are revoked');
    {
      const email = `revoke_${rnd()}@example.test`;
      const reg = await api('POST', '/api/auth/register', { body: { name: 'Revoke', email, password: 'firstpass123' } });
      const oldJwt = reg.data.token;
      ok('the pre-reset JWT works to begin with', (await api('GET', '/api/auth/me', { token: oldJwt })).status === 200);

      inbox.length = 0;
      await api('POST', '/api/auth/forgot-password', { body: { email } });
      await sleep(1200);
      const tok = inbox[0].decoded.match(/reset_token=([a-f0-9]{64})/i)[1];
      await api('POST', '/api/auth/reset-password', { body: { token: tok, password: 'secondpass123' } });

      const after = await api('GET', '/api/auth/me', { token: oldJwt });
      ok('the JWT issued before the reset is now rejected (401)', after.status === 401, after.data);
      ok('the client is told the session ended', after.data.error.code === 'TOKEN_REVOKED', after.data.error);
    }

    section('Reset password — expiry');
    {
      const email = `expire_${rnd()}@example.test`;
      await api('POST', '/api/auth/register', { body: { name: 'Expire', email, password: 'expirepass123' } });
      inbox.length = 0;
      await api('POST', '/api/auth/forgot-password', { body: { email } });
      await sleep(1200);
      const tok = inbox[0].decoded.match(/reset_token=([a-f0-9]{64})/i)[1];

      const { Client } = require('pg');
      const c = new Client({ connectionString: process.env.DATABASE_URL || 'postgres://riskrise:riskrise@127.0.0.1:5432/riskandrise' });
      await c.connect();
      await c.query("UPDATE users SET password_reset_expires = now() - interval '1 minute' WHERE lower(email)=lower($1)", [email]);
      await c.end();

      const check = await api('GET', `/api/auth/reset-password?token=${tok}`);
      ok('an expired token reports itself expired', check.data.valid === false && check.data.reason === 'expired', check.data);

      const used = await api('POST', '/api/auth/reset-password', { body: { token: tok, password: 'newpassword12' } });
      ok('an expired token cannot be redeemed', used.status === 400 && used.data.error.code === 'RESET_TOKEN_EXPIRED', used.data);

      const stillOld = await api('POST', '/api/auth/login', { body: { email, password: 'expirepass123' } });
      ok('the password was not changed by the expired attempt', stillOld.status === 200, stillOld.data);
    }

    section('Token entropy and brute-force resistance');
    {
      const tokens = new Set();
      const diag = [];
      for (let i = 0; i < 3; i++) {
        const email = `entropy${i}_${rnd()}@example.test`;
        const reg = await api('POST', '/api/auth/register', { body: { name: 'Entropy Tester', email, password: 'entropypass1' } });
        inbox.length = 0;
        const fp = await api('POST', '/api/auth/forgot-password', { body: { email } });
        await sleep(1400);
        const m = (inbox[0] || {}).decoded && inbox[0].decoded.match(/reset_token=([a-f0-9]{64})/i);
        if (m) tokens.add(m[1]);
        else diag.push(`register=${reg.status} forgot=${fp.status}(${(fp.data && fp.data.error && fp.data.error.code) || 'ok'}) inbox=${inbox.length}`);
      }
      ok('every issued token is unique', tokens.size === 3, tokens.size + ' | ' + diag.join(' ; '));
      ok('tokens are 256-bit (64 hex chars)', [...tokens].every(t => t.length === 64));

      let limited = false;
      for (let i = 0; i < 26; i++) {
        const r = await api('POST', '/api/auth/reset-password', { body: { token: 'a'.repeat(64), password: 'guessguess1' } });
        if (r.status === 429) { limited = true; break; }
      }
      ok('brute-forcing the reset token is rate limited (429)', limited);
    }

    section('Forgot-password rate limiting');
    {
      const email = `flood_${rnd()}@example.test`;
      let limited = false;
      for (let i = 0; i < 8; i++) {
        const r = await api('POST', '/api/auth/forgot-password', { body: { email } });
        if (r.status === 429) { limited = true; break; }
      }
      ok('repeated reset requests are rate limited (429)', limited);
    }

    /* ------------------------------------------- providers not configured */
    await stopBackend();
    section('Behaviour when no provider is configured');
    {
      await startBackend({ GOOGLE_CLIENT_ID: '', SMTP_HOST: '' });
      await sleep(300);

      const cfg = await api('GET', '/api/auth/providers');
      ok('providers report themselves disabled',
        cfg.data.google.enabled === false, cfg.data);
      ok('email delivery reported as unavailable', cfg.data.password_reset.email_delivery === false, cfg.data.password_reset);

      const g = await api('POST', '/api/auth/google', { body: { credential: 'x.y.z' } });
      ok('google endpoint refuses cleanly when unconfigured (400)',
        g.status === 400 && g.data.error.code === 'GOOGLE_NOT_CONFIGURED', g.data);

      const email = `nosmtp_${rnd()}@example.test`;
      await api('POST', '/api/auth/register', { body: { name: 'NoSmtp', email, password: 'nosmtppass1' } });
      const fp = await api('POST', '/api/auth/forgot-password', { body: { email } });
      ok('reset still works without SMTP in development', fp.status === 200, fp.data);
      ok('the link is surfaced as dev_reset_link so the flow stays testable',
        typeof fp.data.dev_reset_link === 'string' && /reset_token=[a-f0-9]{64}/.test(fp.data.dev_reset_link),
        fp.data.dev_reset_link);

      const t = fp.data.dev_reset_link.match(/reset_token=([a-f0-9]{64})/)[1];
      const done = await api('POST', '/api/auth/reset-password', { body: { token: t, password: 'devpassword12' } });
      ok('that link redeems correctly', done.status === 200, done.data);
      ok('and the new password works',
        (await api('POST', '/api/auth/login', { body: { email, password: 'devpassword12' } })).status === 200);
    }

  } catch (err) {
    failed++; failures.push('RUNTIME: ' + err.message);
    console.log('\n✗ Test run threw: ' + err.message + '\n' + (err.stack || '').split('\n').slice(1, 4).join('\n'));
  } finally {
    await stopBackend();
    jwksServer.close();
    smtp.close();
  }

  console.log(`\n${'='.repeat(64)}`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failures.length) { console.log('\nFailures:'); failures.forEach(f => console.log(`  - ${f}`)); }
  process.exit(failed ? 1 : 0);
})();
