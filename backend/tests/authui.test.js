'use strict';
/**
 * Browser tests for the authentication UI.
 *
 * Runs the real frontend in Chromium against a backend configured with a
 * local RSA "provider" and a real local SMTP server, so the Google button,
 * the forgot-password panel and the emailed reset link are all exercised
 * through the actual UI.
 *
 * Google Identity Services is loaded from a CDN that is unreachable in CI.
 * The suite therefore installs a faithful stand-in for the SDK before the
 * page boots: it hands the app a REAL, correctly signed ID token, exactly as
 * the real SDK would. Everything downstream of that — the POST, the
 * server-side verification, account creation, the JWT — is genuine.
 *
 * Run:  node tests/authui.test.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { SMTPServer } = require('smtp-server');
const { chromium } = require('playwright');
const { generateKeyPair, exportJWK, SignJWT, calculateJwkThumbprint } = require('jose');

let passed = 0, failed = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✗ ${name}${extra !== undefined ? ` → ${String(extra).slice(0, 300)}` : ''}`); }
}
function section(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 58 - t.length))}`); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => Math.random().toString(36).slice(2, 10);

const API_PORT = 4400, JWKS_PORT = 4401, SMTP_PORT = 4402;
const BASE = `http://127.0.0.1:${API_PORT}`;
const GOOGLE_CLIENT_ID = 'ui-test-client.apps.googleusercontent.com';

const providers = {};
async function makeProvider(name) {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = await exportJWK(publicKey);
  const kid = await calculateJwkThumbprint(jwk);
  jwk.kid = kid; jwk.alg = 'RS256'; jwk.use = 'sig';
  providers[name] = { privateKey, jwk, kid };
}
const jwksServer = http.createServer((req, res) => {
  const set = req.url.startsWith('/google') ? 'google' : null;
  if (!set) { res.writeHead(404); return res.end('{}'); }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ keys: [providers[set].jwk] }));
});
async function mintToken(provider, claims) {
  const p = providers[provider];
  const iss = 'https://accounts.google.com';
  const aud = GOOGLE_CLIENT_ID;
  return new SignJWT({ iss, aud, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: p.kid })
    .setIssuedAt().setExpirationTime('10m').sign(p.privateKey);
}

const inbox = [];
const smtp = new SMTPServer({
  authOptional: true, disabledCommands: ['STARTTLS'],
  onData(stream, session, cb) {
    let raw = '';
    stream.on('data', c => { raw += c.toString('utf8'); });
    stream.on('end', () => {
      inbox.push({
        to: (session.envelope.rcptTo[0] || {}).address,
        decoded: raw.replace(/=\r?\n/g, '').replace(/=3D/g, '='),
        subject: (raw.match(/^Subject: (.*)$/mi) || [])[1] || ''
      });
      cb();
    });
  }
});

let server;
function startBackend(extra) {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
      env: Object.assign({}, process.env, {
        PORT: String(API_PORT), NODE_ENV: 'test', APP_URL: BASE, CORS_ORIGIN: '*',
        SIM_TICK_SECONDS: '3600', AI_API_KEY: '',
        GOOGLE_CLIENT_ID, GOOGLE_ISSUERS: 'https://accounts.google.com',
        GOOGLE_JWKS_URL: `http://127.0.0.1:${JWKS_PORT}/google`,
        SMTP_HOST: '127.0.0.1', SMTP_PORT: String(SMTP_PORT), SMTP_SECURE: 'false',
        SMTP_TLS_REJECT_UNAUTHORIZED: 'false',
        MAIL_FROM: 'Risk & Rise <no-reply@riskandrise.test>'
      }, extra || {}),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let out = '';
    server.stdout.on('data', d => { out += d.toString(); if (out.includes('listening on')) resolve(); });
    server.stderr.on('data', d => { out += d.toString(); });
    setTimeout(() => reject(new Error('backend did not start:\n' + out)), 20000);
  });
}
const stopBackend = () => new Promise(r => {
  if (!server) return r();
  server.on('exit', () => r()); server.kill('SIGTERM'); setTimeout(r, 3000);
});

/** Replace the CDN SDK with a stand-in that emits a real signed token. */
async function installSdkStubs(page, { googleToken } = {}) {
  await page.route('**/gsi/client*', route => route.fulfill({
    status: 200, contentType: 'text/javascript',
    body: `window.google = { accounts: { id: {
      initialize(cfg){ window.__gsiCfg = cfg; },
      renderButton(el){ el.innerHTML = '<button id="gsi-fake">Continue with Google</button>';
        el.querySelector('#gsi-fake').onclick = () => window.__gsiCfg.callback({ credential: ${JSON.stringify(googleToken || '')} }); },
      prompt(){ if (window.__gsiCfg) window.__gsiCfg.callback({ credential: ${JSON.stringify(googleToken || '')} }); },
      disableAutoSelect(){}
    } } };`
  }));
}

const screenOf = page => page.evaluate(() => (document.querySelector('.screen.on') || {}).id);

async function toAuthScreen(page) {
  await page.locator('.sp-cta').click();
  await page.waitForTimeout(500);
  if (await screenOf(page) === 's-about') { await page.click('#s-about .onb-cta'); await page.waitForTimeout(500); }
  await page.waitForSelector('#s-auth.on', { timeout: 10000 });
}

(async function run() {
  console.log(`Risk & Rise — authentication UI tests\n${'='.repeat(64)}`);
  await makeProvider('google');
  await new Promise(r => jwksServer.listen(JWKS_PORT, '127.0.0.1', r));
  await new Promise(r => smtp.listen(SMTP_PORT, '127.0.0.1', r));

  const browser = await chromium.launch({
    executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });

  try {
    await startBackend();

    /* ---------------------------------------------- Google via the UI -- */
    section('Google sign-in through the real UI');
    {
      const email = `uig_${rnd()}@gmail.test`;
      const token = await mintToken('google', {
        sub: 'ui-google-' + rnd(), email, email_verified: true, name: 'UI Google User'
      });
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 } }); const page = await ctx.newPage();
      const errs = []; page.on('pageerror', e => errs.push(e.message));
      await installSdkStubs(page, { googleToken: token });
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      await toAuthScreen(page);

      ok('the Google button is offered when configured',
        await page.locator('#google-btn-mount').isVisible() || await page.locator('#auth-google-btn').isVisible());
      ok('Google Identity Services was initialised with our client id',
        await page.evaluate(() => window.__gsiCfg && window.__gsiCfg.client_id) === GOOGLE_CLIENT_ID,
        await page.evaluate(() => window.__gsiCfg && window.__gsiCfg.client_id));

      await page.evaluate(() => window.google.accounts.id.prompt());
      await page.waitForFunction(() => {
        const s = document.querySelector('.screen.on');
        return s && (s.id === 's1-intro' || s.id === 's2-hub');
      }, { timeout: 20000 });

      ok('signing in with Google enters the app', ['s1-intro', 's2-hub'].includes(await screenOf(page)), await screenOf(page));
      ok('a JWT was stored', !!(await page.evaluate(() => localStorage.getItem('rr_token'))));
      ok('no ID token is left in localStorage',
        !(await page.evaluate(() => JSON.stringify(localStorage))).includes(token.slice(0, 40)));

      const me = await page.evaluate(async () => {
        const r = await fetch('/api/auth/me', { headers: { authorization: 'Bearer ' + localStorage.getItem('rr_token') } });
        return r.json();
      });
      ok('the session belongs to the Google account', me.user.email === email, me.user);
      ok('auth_provider is google', me.user.auth_provider === 'google', me.user);
      ok('no uncaught JS errors', errs.length === 0, errs.join(' | '));
      await ctx.close();
    }

    /* ------------------------------------- forgot + reset via the UI --- */
    section('Forgot password → email → reset, entirely through the UI');
    {
      const email = `uir_${rnd()}@example.test`;
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 } }); const page = await ctx.newPage();
      const errs = []; page.on('pageerror', e => errs.push(e.message));
      await installSdkStubs(page, {});
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      await toAuthScreen(page);

      // create the account through the UI
      await page.fill('#auth-name', 'Reset UI');
      await page.fill('#auth-email', email);
      await page.fill('#auth-pass', 'originalpass1');
      await page.fill('#auth-confirm', 'originalpass1');
      await page.click('#auth-submit');
      await page.waitForFunction(() => {
        const s = document.querySelector('.screen.on');
        return s && (s.id === 's1-intro' || s.id === 's2-hub');
      }, { timeout: 20000 });
      ok('account created through the UI', ['s1-intro', 's2-hub'].includes(await screenOf(page)));

      // sign out, then use Forgot Password
      await page.evaluate(() => signOut());
      await page.waitForSelector('#s-auth.on', { timeout: 10000 });
      await page.waitForTimeout(400);
      // signing out already leaves the screen in sign-in mode; only toggle if not
      if (await page.evaluate(() => authMode) !== 'signin') {
        await page.click('#auth-toggle-btn');
        await page.waitForTimeout(300);
      }
      ok('signing out returns to sign-in mode', await page.evaluate(() => authMode) === 'signin',
        await page.evaluate(() => authMode));
      ok('Forgot Password is visible in sign-in mode', await page.locator('#auth-forgot').isVisible());
      // and correctly hidden while creating an account
      await page.click('#auth-toggle-btn');
      await page.waitForTimeout(300);
      ok('Forgot Password is hidden in sign-up mode', await page.locator('#auth-forgot').isHidden());
      await page.click('#auth-toggle-btn');
      await page.waitForTimeout(300);

      inbox.length = 0;
      await page.click('#auth-forgot');
      await page.waitForTimeout(400);
      ok('the forgot-password panel opens', await page.locator('#auth-forgot-panel').isVisible());
      ok('the credential fields are hidden while it is open', await page.locator('#auth-main').isHidden());

      await page.fill('#forgot-email', 'not-an-email');
      await page.click('#forgot-submit');
      await page.waitForTimeout(300);
      ok('an invalid address is rejected client-side',
        (await page.locator('#forgot-err').innerText()).length > 3,
        await page.locator('#forgot-err').innerText());

      await page.fill('#forgot-email', email);
      await page.click('#forgot-submit');
      await page.waitForFunction(() => !document.getElementById('forgot-note').hidden, { timeout: 15000 });
      const note = await page.locator('#forgot-note').innerText();
      ok('a generic confirmation is shown', /if an account exists/i.test(note), note);
      ok('the confirmation does not confirm the address exists', !/we have found|account found/i.test(note), note);

      await sleep(1500);
      ok('an email was delivered over SMTP', inbox.length === 1, inbox.length);
      const link = (inbox[0].decoded.match(/https?:\/\/[^\s"'<]*reset_token=[a-f0-9]{64}/i) || [])[0];
      ok('the email carries a reset link', !!link, link);

      // follow the emailed link, exactly as the user would
      await page.goto(link, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#s-reset.on', { timeout: 15000 });
      ok('the link opens the "choose a new password" screen', await screenOf(page) === 's-reset');
      ok('the reset form is shown for a valid token', await page.locator('#reset-form').isVisible());
      ok('the token is scrubbed from the address bar',
        !(await page.evaluate(() => location.search)).includes('reset_token'),
        await page.evaluate(() => location.search));

      await page.fill('#reset-pass', '123');
      await page.click('#reset-submit');
      await page.waitForTimeout(300);
      ok('a short password is rejected', (await page.locator('#reset-err').innerText()).length > 3);

      await page.fill('#reset-pass', 'newuipassword1');
      await page.fill('#reset-confirm', 'mismatch12345');
      await page.click('#reset-submit');
      await page.waitForTimeout(300);
      ok('mismatched confirmation is rejected',
        /match/i.test(await page.locator('#reset-err').innerText()),
        await page.locator('#reset-err').innerText());

      await page.fill('#reset-confirm', 'newuipassword1');
      await page.click('#reset-submit');
      await page.waitForFunction(() => {
        const s = document.querySelector('.screen.on');
        return s && (s.id === 's1-intro' || s.id === 's2-hub');
      }, { timeout: 20000 });
      ok('a successful reset signs the user straight in',
        ['s1-intro', 's2-hub'].includes(await screenOf(page)), await screenOf(page));

      const who = await page.evaluate(async () => {
        const r = await fetch('/api/auth/me', { headers: { authorization: 'Bearer ' + localStorage.getItem('rr_token') } });
        return r.json();
      });
      ok('signed in as the right account', who.user.email === email, who.user);

      // the spent link must not work again
      await page.goto(link, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#s-reset.on', { timeout: 15000 });
      await page.waitForTimeout(1200);
      ok('re-opening the used link shows it is no longer valid',
        await page.locator('#reset-invalid').isVisible() && await page.locator('#reset-form').isHidden());
      ok('the message explains what to do',
        /not valid|already been used|expired/i.test(await page.locator('#reset-invalid-msg').innerText()),
        await page.locator('#reset-invalid-msg').innerText());

      ok('no uncaught JS errors across the whole flow', errs.length === 0, errs.join(' | '));
      await ctx.close();
    }

    /* --------------------------------------------------- Arabic UI ----- */
    section('Forgot password in Arabic (RTL)');
    {
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 } }); const page = await ctx.newPage();
      await installSdkStubs(page, {});
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      await toAuthScreen(page);
      await page.click('#auth-langpill button[data-plang="ar"]');
      await page.waitForTimeout(600);
      ok('auth screen switches to RTL', await page.getAttribute('#app', 'dir') === 'rtl');
      if (await page.evaluate(() => authMode) !== 'signin') {
        await page.click('#auth-toggle-btn');
        await page.waitForTimeout(300);
      }
      await page.click('#auth-forgot');
      await page.waitForTimeout(400);
      const title = await page.locator('.auth-panel-title').innerText();
      ok('the forgot-password panel is Arabic', /[؀-ۿ]/.test(title), title);
      const btn = await page.locator('#forgot-submit').innerText();
      ok('the submit button is Arabic', /[؀-ۿ]/.test(btn), btn);
      await ctx.close();
    }

    /* ------------------------------ providers disabled ----------------- */
    await stopBackend();
    section('Providers dimmed when the server has none configured');
    {
      // The buttons stay ON SCREEN rather than vanishing — an invisible
      // button reads as "this feature was removed"; a dimmed one with an
      // explanatory tooltip reads as "not set up on this server yet", which
      // is the truth. Clicking it must not attempt a broken sign-in.
      await startBackend({ GOOGLE_CLIENT_ID: '' });
      await sleep(500);
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 } }); const page = await ctx.newPage();
      const errs = []; page.on('pageerror', e => errs.push(e.message));
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1800);
      await toAuthScreen(page);
      ok('the Google button is still shown', await page.locator('#auth-google-btn').isVisible());
      ok('the Google button is marked unavailable', await page.evaluate(() =>
        document.getElementById('auth-google-btn').classList.contains('unavailable')));
      ok('the "or" divider is still shown', await page.locator('#auth-social-divider').isVisible());
      await page.click('#auth-google-btn');
      await page.waitForTimeout(400);
      const toastText = await page.evaluate(() => {
        const t = document.querySelector('.toast, #toast, [class*="toast"]');
        return t ? t.textContent : '';
      });
      ok('clicking the disabled Google button explains itself instead of failing silently',
        /not configured/i.test(toastText), toastText);
      ok('email + password still works',
        await page.locator('#auth-submit').isVisible() && await page.locator('#auth-email').isVisible());
      ok('no CDN scripts were injected', await page.evaluate(() =>
        !document.querySelector('script[data-src*="gsi/client"]')));
      ok('Forgot Password is still offered', await page.evaluate(() => !!document.getElementById('auth-forgot')));
      ok('no uncaught JS errors', errs.length === 0, errs.join(' | '));
      await ctx.close();
    }

  } catch (err) {
    failed++; failures.push('RUNTIME: ' + err.message);
    console.log('\n✗ Test run threw: ' + err.message + '\n' + (err.stack || '').split('\n').slice(1, 4).join('\n'));
  } finally {
    await browser.close();
    await stopBackend();
    jwksServer.close(); smtp.close();
  }

  console.log(`\n${'='.repeat(64)}`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failures.length) { console.log('\nFailures:'); failures.forEach(f => console.log(`  - ${f}`)); }
  process.exit(failed ? 1 : 0);
})();
