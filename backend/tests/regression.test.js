'use strict';
/**
 * Regression tests for the two production defects fixed on 2026-09-02:
 *
 *   1. "Start Assessment does nothing"
 *      - #start-btn carried `disabled`, and .btn[disabled] sets
 *        pointer-events:none, so the click never reached startQuiz()
 *      - startQuiz() had no .catch(), so a failed request was silent
 *      - the API base was guessed from a hard-coded port list
 *      - a cross-origin frontend was blocked by CORS with no explanation
 *
 *   2. "[sim] tick failed: Cannot read properties of undefined (reading 'id')"
 *      - covered by the backend guard; see tests/api.test.js and the
 *        marketSimulationService warnOnce() path.
 *
 * Requires the backend to be running.  node tests/regression.test.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..', 'frontend');
const API = 'http://localhost:4000';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

function staticServer(port) {
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'text/plain' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => srv.listen(port, () => r(srv)));
}

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (x !== undefined ? ' → ' + x : '')); } };

async function signUp(page, origin, tag) {
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.locator('.sp-cta').click(); await page.waitForTimeout(500);
  if (await page.evaluate(() => document.querySelector('.screen.on').id) === 's-about') {
    await page.click('#s-about .onb-cta'); await page.waitForTimeout(500);
  }
  await page.fill('#auth-name', tag);
  await page.fill('#auth-email', `${tag}_${Math.random().toString(36).slice(2, 8)}@rr.test`);
  await page.fill('#auth-pass', 'verify12345');
  await page.fill('#auth-confirm', 'verify12345');
  await page.click('#auth-submit');
  await page.waitForTimeout(3000);
}
const toastOf = page => page.evaluate(() => {
  const t = document.getElementById('toast');
  return t.classList.contains('on') ? t.textContent : null;
});

(async () => {
  const browser = await chromium.launch({
    executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });

  /* ---- FIX 1: language not chosen → click lands and explains ---- */
  console.log('\nFIX 1 — Start button is no longer inert when no language is chosen');
  {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await signUp(page, API, 'fix1');
    ok('reached the assessment intro', await page.evaluate(() => document.querySelector('.screen.on').id) === 's1-intro');
    ok('button is clickable (pointer-events)', await page.evaluate(() => getComputedStyle(document.getElementById('start-btn')).pointerEvents) === 'auto');
    let clickErr = null;
    try { await page.click('#start-btn', { timeout: 3000 }); } catch (e) { clickErr = 'click blocked'; }
    await page.waitForTimeout(400);
    ok('the click actually lands', !clickErr, clickErr);
    ok('user gets a visible explanation', /language/i.test(await toastOf(page) || ''), JSON.stringify(await toastOf(page)));
    ok('language picker is highlighted', await page.locator('.langpick.needs-pick').count() === 1);
    ok('no uncaught JS errors', errs.length === 0, errs.join(' | '));
    await page.click('.langopt[data-lang="en"]'); await page.waitForTimeout(500);
    await page.click('#start-btn'); await page.waitForTimeout(2000);
    ok('after choosing a language the quiz opens',
      await page.evaluate(() => document.querySelector('.screen.on').id) === 's1-quiz' &&
      await page.locator('#q-opts .opt').count() === 4);
    await ctx.close();
  }

  /* ---- FIX 2: questions request fails → visible error, no blank screen ---- */
  console.log('\nFIX 2 — a failing questions request is surfaced, not swallowed');
  {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.addInitScript(() => {
      window.__unhandled = [];
      addEventListener('unhandledrejection', e => window.__unhandled.push(String(e.reason)));
    });
    await signUp(page, API, 'fix2');
    await page.click('.langopt[data-lang="en"]'); await page.waitForTimeout(500);
    await page.route('**/api/assessment/questions*', r => r.abort('failed'));
    await page.evaluate(() => { quizQ = []; });
    await page.click('#start-btn');
    await page.waitForTimeout(2500);
    ok('stays on the intro screen (no blank quiz)',
      await page.evaluate(() => document.querySelector('.screen.on').id) === 's1-intro');
    ok('user sees an error message', !!(await toastOf(page)), JSON.stringify(await toastOf(page)));
    ok('no unhandled promise rejection', (await page.evaluate(() => window.__unhandled)).length === 0,
      JSON.stringify(await page.evaluate(() => window.__unhandled)));
    ok('no uncaught JS errors', errs.length === 0, errs.join(' | '));
    ok('button restored, not stuck on "Loading…"',
      !(await page.locator('#start-btn').isDisabled()) &&
      !/Loading/.test(await page.locator('#start-btn').innerText()));
    // recover
    await page.unroute('**/api/assessment/questions*');
    await page.click('#start-btn'); await page.waitForTimeout(2500);
    ok('retrying after the failure works', await page.evaluate(() => document.querySelector('.screen.on').id) === 's1-quiz');
    await ctx.close();
  }

  /* ---- FIX 3: cross-origin (Live Server :5500) now allowed ---- */
  console.log('\nFIX 3 — frontend served from :5500 (Live Server) now reaches the API');
  {
    const srv = await staticServer(5500);
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const corsErrs = [];
    page.on('console', m => { if (/CORS/i.test(m.text())) corsErrs.push(m.text()); });
    await signUp(page, 'http://localhost:5500', 'fix3');
    ok('sign-up succeeds cross-origin',
      ['s1-intro', 's2-hub'].includes(await page.evaluate(() => document.querySelector('.screen.on').id)),
      await page.evaluate(() => document.querySelector('.screen.on').id));
    ok('no CORS errors in the console', corsErrs.length === 0, corsErrs[0]);
    await page.click('.langopt[data-lang="en"]'); await page.waitForTimeout(500);
    await page.click('#start-btn'); await page.waitForTimeout(2500);
    ok('assessment opens cross-origin',
      await page.evaluate(() => document.querySelector('.screen.on').id) === 's1-quiz' &&
      await page.locator('#q-opts .opt').count() === 4);
    ok('no API-down banner shown when reachable', await page.locator('#api-down').count() === 0);
    await ctx.close(); srv.close();
  }

  /* ---- FIX 4: genuinely blocked origin → visible banner at boot ---- */
  console.log('\nFIX 4 — a blocked origin now tells the user instead of failing silently');
  {
    const srv = await staticServer(9977);
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    await page.goto('http://localhost:9977', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    ok('API-down banner is displayed', await page.locator('#api-down').count() === 1);
    const txt = await page.locator('#api-down').innerText().catch(() => '');
    ok('banner names the offending origin', txt.includes('localhost:9977'), txt.slice(0, 160));
    ok('banner names CORS_ORIGIN as the fix', /CORS_ORIGIN/.test(txt), txt.slice(0, 160));
    await ctx.close(); srv.close();
  }

  await browser.close();
  console.log(`\n${'='.repeat(60)}\nVERIFICATION: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
