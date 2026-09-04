'use strict';
/**
 * Risk & Rise — browser (UI) end-to-end test.
 * Drives the real frontend in Chromium against the real backend + PostgreSQL.
 *
 *   node tests/ui.test.js            (backend must be running)
 *   BASE=http://localhost:4000 node tests/ui.test.js
 */
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4000';

let passed = 0, failed = 0;
const failures = [];
const consoleErrors = [];
const pageErrors = [];

function ok(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else {
    failed++; failures.push(name);
    console.log(`  ✗ ${name}${extra !== undefined ? ` → ${String(extra).slice(0, 300)}` : ''}`);
  }
}
function section(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 58 - t.length))}`); }

const rnd = Math.random().toString(36).slice(2, 8);
const EMAIL = `ui_${rnd}@riskandrise.test`;
const PASS = 'uitest1234';

(async function run() {
  console.log(`Risk & Rise UI tests → ${BASE}\n${'='.repeat(64)}`);

  const browser = await chromium.launch({
    executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 } });
  const page = await ctx.newPage();

  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(e.message));

  const screen = () => page.evaluate(() => {
    const on = document.querySelector('.screen.on');
    return on ? on.id : null;
  });
  const text = sel => page.locator(sel).first().innerText().catch(() => '');
  const wait = ms => page.waitForTimeout(ms);

  try {
    /* ------------------------------------------------- load & splash --- */
    section('Load, boot and splash');
    await page.goto(BASE, { waitUntil: 'networkidle' });
    ok('page loads', (await page.title()).includes('Risk'), await page.title());
    ok('stylesheet applied (dark brand background)',
      await page.evaluate(() => getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)'));
    ok('phone frame rendered', await page.locator('.phone .screen-wrap').count() === 1);
    ok('splash screen is showing', await screen() === 's0-splash', await screen());
    ok('brand wordmark present', (await text('.sp-logo')).replace(/\s+/g, ' ').includes('Risk'), await text('.sp-logo'));
    ok('journey map has all 7 stages', await page.locator('#seqmap span').count() === 7);
    ok('no page errors during boot', pageErrors.length === 0, pageErrors.join(' | '));

    /* ------------------------------------------------------ onboarding - */
    section('Onboarding & introduction');
    await page.locator('.sp-cta').click();
    await wait(400);
    ok('splash leads to the game introduction', await screen() === 's-about', await screen());
    ok('introduction lists the feature bullets', await page.locator('.about-feat').count() === 6);

    await page.locator('#s-about .onb-cta').click();
    await wait(400);
    ok('introduction leads to sign-up', await screen() === 's-auth', await screen());

    /* ------------------------------------------------------------ auth - */
    section('Registration, protected app, sign out, sign in');
    ok('auth screen defaults to Create account',
      (await text('#auth-submit')).includes('Create account'), await text('#auth-submit'));

    await page.fill('#auth-email', 'not-an-email');
    await page.fill('#auth-pass', 'short');
    await page.click('#auth-submit');
    await wait(200);
    ok('client-side validation blocks a bad email',
      (await text('#auth-err')).length > 0, await text('#auth-err'));

    await page.fill('#auth-name', 'UI Tester');
    await page.fill('#auth-email', EMAIL);
    await page.fill('#auth-pass', PASS);
    await page.fill('#auth-confirm', 'different');
    await page.click('#auth-submit');
    await wait(250);
    ok('mismatched passwords are rejected',
      (await text('#auth-err')).toLowerCase().includes('match'), await text('#auth-err'));

    await page.fill('#auth-confirm', PASS);
    await page.click('#auth-submit');
    await page.waitForFunction(() => {
      const s = document.querySelector('.screen.on');
      return s && (s.id === 's1-intro' || s.id === 's2-hub');
    }, { timeout: 15000 });
    ok('registration signs the user in and enters the journey',
      ['s1-intro', 's2-hub'].includes(await screen()), await screen());
    ok('a JWT was stored by the API client',
      !!(await page.evaluate(() => localStorage.getItem('rr_token'))));
    ok('no password is stored in the browser',
      !(await page.evaluate(() => JSON.stringify(localStorage))).includes(PASS));

    /* ------------------------------------------------------- language -- */
    section('Bilingual · RTL / LTR');
    // The Start button must stay CLICKABLE before a language is chosen — it used
    // to be `disabled` (pointer-events:none), which swallowed the click and gave
    // the user no feedback at all. It is now dimmed, and clicking explains why.
    ok('Start assessment is dimmed but still clickable before a language is chosen',
      !(await page.locator('#start-btn').isDisabled()) &&
      await page.evaluate(() => getComputedStyle(document.getElementById('start-btn')).pointerEvents) === 'auto' &&
      await page.locator('#start-btn.awaiting-pick').count() === 1);
    await page.click('#start-btn');
    await wait(400);
    ok('clicking without a language explains what to do',
      await page.evaluate(() => {
        const t = document.getElementById('toast');
        return t.classList.contains('on') && /language|لغة/i.test(t.textContent);
      }),
      await page.evaluate(() => document.getElementById('toast').textContent));
    ok('the assessment did not open without a language',
      await page.evaluate(() => document.querySelector('.screen.on').id) === 's1-intro');
    await page.click('.langopt[data-lang="ar"]');
    await wait(500);
    ok('choosing Arabic switches the app to RTL',
      await page.getAttribute('#app', 'dir') === 'rtl', await page.getAttribute('#app', 'dir'));
    ok('Arabic text is rendered', /[؀-ۿ]/.test(await text('#s1-intro h1')), await text('#s1-intro h1'));
    await page.click('.langopt[data-lang="en"]');
    await wait(500);
    ok('switching back restores LTR', await page.getAttribute('#app', 'dir') === 'ltr');
    ok('English text restored', /investing level/i.test(await text('#s1-intro h1')), await text('#s1-intro h1'));
    ok('Start assessment is fully enabled after choosing a language',
      !(await page.locator('#start-btn').isDisabled()) &&
      await page.locator('#start-btn.awaiting-pick').count() === 0);

    /* ----------------------------------------------------- assessment -- */
    section('Assessment flow');
    await page.click('#start-btn');
    await page.waitForSelector('#q-opts .opt', { timeout: 10000 });
    ok('assessment opens with questions from the API', await screen() === 's1-quiz', await screen());
    ok('first question rendered', (await text('#q-title')).length > 10, await text('#q-title'));
    ok('four options offered', await page.locator('#q-opts .opt').count() === 4);

    let questionsAnswered = 0;
    for (let i = 0; i < 10; i++) {
      const s = await screen();
      if (s !== 's1-quiz') break;
      await page.locator('#q-opts .opt').nth(2).click();
      await page.waitForSelector('#q-ai:visible', { timeout: 8000 });
      questionsAnswered++;
      if (i === 0) ok('answering shows immediate AI feedback', (await text('#q-aitxt')).length > 10, await text('#q-aitxt'));
      await page.click('#q-next');
      await wait(500);
    }
    ok('all six questions answered', questionsAnswered === 6, questionsAnswered);
    await page.waitForSelector('#s1-result.on', { timeout: 10000 });
    ok('result screen shown', await screen() === 's1-result', await screen());
    const score = await text('#res-skill');
    ok('skill score displayed', /\d+/.test(score), score);
    ok('investor tier + risk profile displayed', (await text('#res-tier')).includes('·'), await text('#res-tier'));
    ok('risk awareness bar filled',
      parseFloat(await page.evaluate(() => document.getElementById('res-riskbar').style.width)) > 0);
    ok('personalised roadmap generated', (await text('#res-path')).includes('→'), await text('#res-path'));

    /* -------------------------------------------------------- learning - */
    section('Learning hub & lesson completion');
    await page.click('#res-cta');
    await page.waitForSelector('#s2-hub.on', { timeout: 10000 });
    await page.waitForSelector('#lesson-nodes .node', { timeout: 10000 });
    ok('learning hub shows the personalised journey',
      await page.locator('#lesson-nodes .node').count() === 5,
      await page.locator('#lesson-nodes .node').count());
    ok('"why this path" explanation generated', (await text('#hub-why')).length > 60);
    ok('progress reads 0/5', (await text('#hub-progress')) === '0/5', await text('#hub-progress'));
    ok('tab bar is visible inside the app', await page.locator('#tabbar').isVisible());
    ok('Crises tab starts locked', await page.locator('#t-crises.locked').count() === 1);

    await page.click('#hub-continue');
    await page.waitForSelector('#s2-lesson.on', { timeout: 10000 });
    await page.waitForFunction(() => document.getElementById('les-body').textContent.length > 20, { timeout: 10000 });
    ok('lesson opens with content from the database', (await text('#les-body')).length > 40);
    ok('mini quiz rendered', await page.locator('#mq-opts .opt').count() >= 2);

    const optCount = await page.locator('#mq-opts .opt').count();
    for (let i = 0; i < optCount; i++) {
      await page.locator('#mq-opts .opt').nth(i).click();
      await wait(200);
      if (await page.locator('#mq-ai').isVisible()) break;
    }
    ok('mini quiz gives an explanation', (await text('#mq-txt')).length > 10, await text('#mq-txt'));

    ok('allocation exercise starts at 100%', (await text('#alloc-total')).includes('100%'), await text('#alloc-total'));
    ok('live AI feedback on the allocation', (await text('#ex-txt')).length > 20);

    // push the first slider to 90 → should warn about concentration and stay at 100 total
    await page.evaluate(() => { const s = document.getElementById('sl1'); s.value = 90; alloc(0); });
    await wait(200);
    ok('sliders rebalance to keep the total at 100%', (await text('#alloc-total')).includes('100%'), await text('#alloc-total'));
    ok('concentration warning appears at 90%', /concentrat/i.test(await text('#ex-txt')), await text('#ex-txt'));
    await page.evaluate(() => { const s = document.getElementById('sl1'); s.value = 40; alloc(0); });
    await wait(200);

    await page.click('#ex-submit');
    await page.waitForSelector('#s2-complete.on', { timeout: 12000 });
    ok('lesson completion screen shown', await screen() === 's2-complete', await screen());
    await wait(900);
    ok('XP awarded and animated', /\+\d+/.test(await text('#lc-xp')), await text('#lc-xp'));
    ok('coins awarded', /\+\d+/.test(await text('#lc-coins-n')), await text('#lc-coins-n'));
    ok('Stage 3 unlock banner shown', await page.locator('#lc-unlock').isVisible());
    ok('Crises tab is now unlocked', await page.locator('#t-crises.locked').count() === 0);

    /* ---------------------------------------------------------- market - */
    section('Market · assets, BUY and SELL');
    await page.click('#t-market');
    await page.waitForSelector('#s10-market.on', { timeout: 10000 });
    await page.waitForSelector('#mk-assets .arow', { timeout: 10000 });
    const assetRows = await page.locator('#mk-assets .arow').count();
    ok('assets load from the API', assetRows >= 7, assetRows);
    ok('virtual balance shown', /[\d,]+\.\d\d/.test(await text('#mk-balance')), await text('#mk-balance'));
    const startBalance = parseFloat((await text('#mk-balance')).replace(/,/g, ''));
    ok('starting balance is the seeded virtual balance', startBalance > 0, startBalance);

    await page.locator('#mk-assets .arow').first().click();
    await page.waitForSelector('#s10-asset.on', { timeout: 10000 });
    await page.waitForFunction(() => !/Loading/.test(document.getElementById('as-name').textContent), { timeout: 10000 });
    ok('asset detail opens', (await text('#as-name')).length > 3, await text('#as-name'));
    ok('price chart drawn from price history', await page.locator('#as-spark svg polyline').count() === 1);
    ok('order preview computed', (await text('#as-order-total')) !== '—', await text('#as-order-total'));

    // invalid quantity
    await page.fill('#as-qty', '0');
    await page.click('#as-buy');
    await wait(400);
    ok('BUY with quantity 0 is refused in the UI', (await text('#as-err')).length > 5, await text('#as-err'));

    // over-budget quantity → backend error surfaced, no fake success
    await page.fill('#as-qty', '999999');
    await page.click('#as-buy');
    await wait(1200);
    ok('over-budget BUY shows the real backend error',
      /balance|funds/i.test(await text('#as-err')), await text('#as-err'));

    // real buy
    await page.fill('#as-qty', '25');
    await page.click('#as-buy');
    await page.waitForFunction(() => {
      const el = document.getElementById('as-holding');
      return el && el.style.display !== 'none';
    }, { timeout: 12000 });
    ok('BUY succeeds and the holding appears', await page.locator('#as-holding').isVisible());
    ok('holding shows quantity 25', (await text('#as-h-qty')) === '25', await text('#as-h-qty'));
    ok('average purchase price recorded', /[\d,]+\.\d\d/.test(await text('#as-h-avg')), await text('#as-h-avg'));
    const afterBuyBalance = parseFloat((await text('#as-balance')).replace(/,/g, ''));
    ok('virtual balance decreased after the BUY', afterBuyBalance < startBalance,
      { before: startBalance, after: afterBuyBalance });

    // sell half
    await page.fill('#as-qty', '10');
    await page.click('#as-sell');
    await page.waitForFunction(() => document.getElementById('as-h-qty').textContent === '15', { timeout: 12000 });
    ok('SELL reduces the holding to 15', (await text('#as-h-qty')) === '15', await text('#as-h-qty'));
    const afterSellBalance = parseFloat((await text('#as-balance')).replace(/,/g, ''));
    ok('virtual balance increased after the SELL', afterSellBalance > afterBuyBalance,
      { afterBuy: afterBuyBalance, afterSell: afterSellBalance });

    /* -------------------------------------------------- market events -- */
    section('Market events change prices and portfolio value');
    await page.click('#s10-asset .backbtn');
    await page.waitForSelector('#s10-market.on', { timeout: 10000 });
    await page.waitForSelector('#mk-assets .arow', { timeout: 10000 });

    const pricesBefore = await page.evaluate(() =>
      [...document.querySelectorAll('#mk-assets .arow')].map(r => r.querySelector('.px b').textContent));
    const netBefore = await text('#mk-networth');

    await page.selectOption('#mk-event-pick', 'recession');
    await page.click('#mk-run-event');
    await page.waitForFunction(() => {
      const e = document.getElementById('mk-event');
      return e && e.style.display !== 'none';
    }, { timeout: 12000 });
    ok('triggering a market event shows the live event banner', await page.locator('#mk-event').isVisible());
    ok('event name displayed', (await text('#mk-event-name')).length > 3, await text('#mk-event-name'));
    ok('event countdown displayed', /\d+s/.test(await text('#mk-event-time')), await text('#mk-event-time'));

    await wait(800);
    const pricesAfter = await page.evaluate(() =>
      [...document.querySelectorAll('#mk-assets .arow')].map(r => r.querySelector('.px b').textContent));
    const changedCount = pricesAfter.filter((p, i) => p !== pricesBefore[i]).length;
    ok('asset prices moved in response to the event', changedCount > 0, { changed: changedCount });
    ok('portfolio net worth changed with the market', (await text('#mk-networth')) !== netBefore,
      { before: netBefore, after: await text('#mk-networth') });

    /* -------------------------------------------------------- portfolio */
    section('Portfolio screen');
    await page.evaluate(() => openPortfolio());
    await page.waitForSelector('#s10-portfolio.on', { timeout: 10000 });
    await page.waitForSelector('#pf-holdings .hrow', { timeout: 10000 });
    ok('portfolio lists the holding', await page.locator('#pf-holdings .hrow').count() >= 1);
    ok('net worth shown', /[\d,]+\.\d\d/.test(await text('#pf-networth')), await text('#pf-networth'));
    ok('profit / loss shown with a sign', /[+−]/.test(await text('#pf-pl')), await text('#pf-pl'));
    ok('diversification score shown', /\d+\/100/.test(await text('#pf-div')), await text('#pf-div'));
    ok('allocation bars rendered', await page.locator('#pf-alloc .allocrow').count() >= 2);
    ok('transactions persisted and listed', await page.locator('#pf-tx .txrow').count() >= 2,
      await page.locator('#pf-tx .txrow').count());

    /* ----------------------------------------------------------- crises */
    section('Historical crises');
    await page.click('#t-crises');
    await page.waitForSelector('#s3-select.on', { timeout: 10000 });
    await page.waitForSelector('#crisis-cards .card', { timeout: 10000 });
    ok('three crises listed', await page.locator('#crisis-cards .card').count() === 3);
    ok('investment simulation gate starts locked', await page.locator('#sim-card.locked').count() === 1);

    await page.locator('#crisis-cards .card').first().click();
    await page.waitForSelector('#s3-stage.on', { timeout: 10000 });
    ok('crisis stage opens', (await text('#cr-title')).length > 4, await text('#cr-title'));
    ok('market impact table rendered', await page.locator('#cr-impacts .impact').count() >= 3);
    ok('four decision choices offered', await page.locator('#cr-choices .choice').count() === 4);

    await page.locator('#cr-choices .choice').nth(1).click();
    await page.waitForSelector('#s3-debrief.on', { timeout: 12000 });
    ok('AI debrief shown after the decision', (await text('#s3-verdict')).length > 4, await text('#s3-verdict'));
    ok('what-actually-happened timeline shown', await page.locator('#cr-timeline .mile').count() >= 3);

    await page.click('#debrief-continue');
    await page.waitForSelector('#s4-home.on', { timeout: 10000 });
    ok('completing a crisis unlocks AI Scenarios', await page.locator('#t-scen.locked').count() === 0);

    /* -------------------------------------------------------- scenarios */
    section('AI scenarios');
    await page.waitForFunction(() => !/Loading/.test(document.getElementById('sc-headline').textContent), { timeout: 10000 });
    ok('scenario loaded', (await text('#sc-headline')).length > 10, await text('#sc-headline'));
    ok('simulated market reaction shown', await page.locator('#sc-assets .impact').count() >= 3);
    const scOptions = await page.locator('#sc-options .sc-opt').count();
    ok('decision options offered', scOptions >= 4, scOptions);

    await page.locator('#sc-options .sc-opt').nth(1).click();
    await page.waitForSelector('#sc-outcome:visible', { timeout: 12000 });
    ok('outcome panel shown', (await text('#oc-pnl')).length > 1, await text('#oc-pnl'));
    ok('AI mentor feedback shown', (await text('#sc-fbtxt')).length > 30);
    ok('investing lesson shown', (await text('#sc-lessontxt')).length > 20);

    await page.click('#sc-regen');
    await wait(600);
    ok('generate-new-scenario produces a fresh scenario',
      await page.locator('#sc-outcome').isHidden());

    /* ------------------------------------------------------- AI coach -- */
    section('AI Coach (frontend → backend → AI → backend → frontend)');
    await page.click('#coachfab');
    await page.waitForSelector('#coachOv.on', { timeout: 8000 });
    ok('coach sheet opens', await page.locator('#coachOv').isVisible());
    await page.waitForSelector('#coachOv .qbtns .qbtn', { timeout: 8000 });
    ok('suggested questions loaded from the backend',
      await page.locator('#coachOv .qbtns .qbtn').count() >= 3);
    ok('educational disclaimer shown in the coach',
      /not a licensed/i.test(await text('#coach-disclaimer')), await text('#coach-disclaimer'));

    const before = await page.locator('#chat .msg').count();
    await page.fill('#coach-input', 'Why did my portfolio change?');
    await page.click('#coach-send');
    await page.waitForFunction(c => document.querySelectorAll('#chat .msg').length >= c + 2,
      before, { timeout: 25000 });
    await wait(400);
    const answer = await page.evaluate(() => {
      // the bubble immediately after the user's question is the coach's answer
      const msgs = [...document.querySelectorAll('#chat .msg')];
      const meIdx = msgs.map(m => m.className).lastIndexOf('msg me');
      return msgs[meIdx + 1] ? msgs[meIdx + 1].textContent : '';
    });
    ok('coach answered', answer.length > 40, answer.slice(0, 120));
    ok('answer references the user\'s real simulated portfolio',
      /portfolio|holding|diversif|balance/i.test(answer), answer.slice(0, 120));
    ok('no API key is present anywhere in the page',
      !(await page.content()).match(/sk-ant|sk-proj|AI_API_KEY/i));

    await page.click('#coachOv .qbtns .ins-btn');
    await page.waitForSelector('#s5-insights.on', { timeout: 10000 });
    ok('coach insights screen opens', await screen() === 's5-insights');
    await page.waitForFunction(() => parseInt(document.getElementById('ins-decisions').textContent, 10) > 0,
      null, { timeout: 12000 }).catch(() => {});
    ok('decisions logged counted', parseInt(await text('#ins-decisions'), 10) > 0, await text('#ins-decisions'));
    ok('learning progress shown', /%/.test(await text('#ins-progress')), await text('#ins-progress'));
    ok('strength identified', (await text('#ins-strength')).includes('/100'), await text('#ins-strength'));

    /* ----------------------------------------------------- gamification */
    section('Gamification');
    await page.click('#t-reward');
    await page.waitForSelector('#s6-home.on', { timeout: 10000 });
    await page.waitForSelector('#rw-chal .chal', { timeout: 10000 });
    ok('challenges rendered', await page.locator('#rw-chal .chal').count() >= 3);
    ok('XP shown', parseInt((await text('#rw-xp')).replace(/,/g, ''), 10) > 0, await text('#rw-xp'));
    ok('coins shown', parseInt((await text('#rw-coins')).replace(/,/g, ''), 10) > 0, await text('#rw-coins'));
    ok('achievement badges rendered', await page.locator('#rw-badges .b').count() >= 8);
    ok('some achievements are unlocked',
      await page.locator('#rw-badges .b:not(.lock)').count() >= 2,
      await page.locator('#rw-badges .b:not(.lock)').count());

    await page.locator('.seg button').nth(1).click();
    await wait(300);
    ok('milestones tab switches', await page.locator('#rw-mile').isVisible());
    ok('milestones rendered', await page.locator('#rw-mile .mile').count() >= 5);
    await page.locator('.seg button').nth(0).click();
    await wait(200);

    /* ------------------------------------------------------------ teams */
    section('Teams & leaderboard');
    await page.evaluate(() => openTeams());
    await page.waitForSelector('#s11-teams.on', { timeout: 10000 });
    await page.waitForSelector('#tm-list .tmrow', { timeout: 10000 });
    ok('teams list loads', await page.locator('#tm-list .tmrow').count() >= 4);
    ok('create-team form shown when not in a team', await page.locator('#tm-create').isVisible());

    const teamName = `UI Squad ${rnd}`;
    await page.fill('#tm-name', teamName);
    await page.fill('#tm-desc', 'Created by the UI test');
    await page.click('#tm-create-btn');
    await page.waitForFunction(() => {
      const el = document.getElementById('tm-mine');
      return el && el.style.display !== 'none';
    }, { timeout: 12000 });
    ok('team created and shown as "your team"', (await text('#tm-mine-name')) === teamName, await text('#tm-mine-name'));
    ok('strategic score computed for the new team',
      parseInt(await text('#tm-mine-score'), 10) >= 0, await text('#tm-mine-score'));
    ok('create form hidden while in a team', await page.locator('#tm-create').isHidden());

    await page.evaluate(() => openLeaderboard());
    await page.waitForSelector('#s8-leader.on', { timeout: 10000 });
    await page.waitForSelector('#lb-list .lbrow', { timeout: 10000 });
    ok('leaderboard rows rendered', await page.locator('#lb-list .lbrow').count() >= 5);
    ok('best strategy team named', (await text('#lb-best-name')).length > 2, await text('#lb-best-name'));
    ok('why-they-lead explanation shown', (await text('#lb-best-why')).length > 60);
    await page.locator('#lb-list .lbrow').first().click();
    await wait(300);
    ok('tapping a row reveals the score breakdown',
      await page.locator('#lb-list .bd').first().isVisible());

    await page.evaluate(() => openTeams());
    await page.waitForSelector('#tm-mine', { timeout: 10000 });
    await page.click('#tm-leave');
    await page.waitForFunction(() => {
      const el = document.getElementById('tm-create');
      return el && el.style.display !== 'none';
    }, { timeout: 12000 });
    ok('leaving a team restores the create form', await page.locator('#tm-create').isVisible());

    /* --------------------------------------------------------- settings */
    section('Settings & preferences');
    await page.evaluate(() => openSettings());
    await page.waitForSelector('#s9-settings.on', { timeout: 10000 });
    ok('settings screen opens', await screen() === 's9-settings');
    ok('account email shown', (await text('#set-email')) === EMAIL, await text('#set-email'));

    await page.click('#sw-reduceMotion');
    await wait(300);
    ok('reduced-motion toggle applies a class',
      await page.evaluate(() => document.getElementById('app').classList.contains('reduce-motion')));
    await page.click('#sw-reduceMotion');
    await wait(200);

    await page.locator('#seg-tsz button').nth(2).click();
    await wait(300);
    ok('text size preference applies',
      await page.evaluate(() => document.getElementById('app').classList.contains('tsz-lg')));
    await page.locator('#seg-tsz button').nth(1).click();
    await wait(200);

    await page.locator('.set-acc').first().click();
    await wait(400);
    ok('about accordion opens', await page.locator('.set-acc.open').count() === 1);

    /* -------------------------------------- persistence across sessions */
    section('Cross-device persistence (fresh browser context)');
    const ctx2 = await browser.newContext({ viewport: { width: 1100, height: 1000 } });
    const page2 = await ctx2.newPage();
    const errs2 = [];
    page2.on('pageerror', e => errs2.push(e.message));
    await page2.goto(BASE, { waitUntil: 'networkidle' });
    await page2.locator('.sp-cta').click();
    await page2.waitForFunction(() => {
      const s = document.querySelector('.screen.on');
      return s && (s.id === 's-about' || s.id === 's-auth');
    }, null, { timeout: 10000 });
    if (await page2.evaluate(() => document.querySelector('.screen.on').id) === 's-about') {
      await page2.click('#s-about .onb-cta');
    }
    await page2.waitForSelector('#s-auth.on', { timeout: 10000 });
    await page2.click('#auth-toggle-btn');
    await page2.fill('#auth-email', EMAIL);
    await page2.fill('#auth-pass', PASS);
    await page2.click('#auth-submit');
    await page2.waitForSelector('#s2-hub.on', { timeout: 20000 });
    ok('signing in on a clean browser goes straight to the hub',
      await page2.evaluate(() => document.querySelector('.screen.on').id) === 's2-hub');
    await page2.waitForSelector('#lesson-nodes .node', { timeout: 10000 });
    const progress2 = await page2.locator('#hub-progress').innerText();
    ok('learning progress persisted across devices', progress2 === '1/5', progress2);
    ok('completed lesson shown as complete on the new device',
      await page2.locator('#lesson-nodes .node .pos').count() >= 1);
    await page2.evaluate(() => openPortfolio());
    await page2.waitForSelector('#pf-holdings .hrow', { timeout: 12000 });
    ok('portfolio persisted across devices', await page2.locator('#pf-holdings .hrow').count() >= 1);
    ok('transactions persisted across devices', await page2.locator('#pf-tx .txrow').count() >= 2);
    ok('no page errors in the second session', errs2.length === 0, errs2.join(' | '));
    await ctx2.close();

    /* ------------------------------------------------ sign out / in ---- */
    section('Sign out and sign back in');
    await page.evaluate(() => openSettings());
    await page.waitForSelector('#s9-settings.on');
    await page.click('#set-signout');
    await page.waitForSelector('#s-auth.on', { timeout: 10000 });
    ok('sign out returns to the auth screen', await screen() === 's-auth');
    ok('token cleared on sign out',
      !(await page.evaluate(() => localStorage.getItem('rr_token'))));

    await page.fill('#auth-email', EMAIL);
    await page.fill('#auth-pass', PASS);
    await page.click('#auth-submit');
    await page.waitForSelector('#s2-hub.on', { timeout: 20000 });
    ok('signing back in restores the session', await screen() === 's2-hub');

    /* ------------------------------- historical investment simulation -- */
    section('Historical investment simulation (Stage 3 gate)');
    await page.click('#t-crises');
    await page.waitForSelector('#s3-select.on', { timeout: 10000 });
    await page.waitForSelector('#crisis-cards .card', { timeout: 10000 });
    for (let i = 1; i < 3; i++) {
      await page.locator('#crisis-cards .card').nth(i).click();
      await page.waitForSelector('#s3-stage.on', { timeout: 10000 });
      await page.locator('#cr-choices .choice').nth(1).click();
      await page.waitForSelector('#s3-debrief.on', { timeout: 12000 });
      await page.locator('#s3-debrief .backbtn').click();
      await page.waitForSelector('#s3-select.on', { timeout: 10000 });
      await wait(400);
    }
    ok('completing every crisis unlocks the Investment Simulation gate',
      await page.locator('#sim-card.locked').count() === 0);
    await page.click('#sim-card');
    await page.waitForSelector('#s3-sim.on', { timeout: 12000 });
    await wait(900);
    ok('historical simulation module mounts',
      (await page.locator('#sim-root').innerHTML()).length > 500,
      (await page.locator('#sim-root').innerHTML()).length);
    await page.evaluate(() => { go('s3-select'); setTab('t-crises'); renderCrisisCards(); });
    await wait(400);

    /* ----------------------------------------- Arabic across the app --- */
    section('Arabic (RTL) across the whole application');
    await page.evaluate(() => chooseLang('ar'));
    await wait(700);
    ok('app switches to RTL', await page.getAttribute('#app', 'dir') === 'rtl');
    await page.click('#t-market');
    await page.waitForSelector('#s10-market.on', { timeout: 10000 });
    await page.waitForSelector('#mk-assets .arow', { timeout: 10000 });
    ok('market asset names are Arabic', /[؀-ۿ]/.test(await text('#mk-assets .arow .nm')),
      await text('#mk-assets .arow .nm'));
    ok('market disclaimer is Arabic', /[؀-ۿ]/.test(await text('#mk-disclaimer')));
    await page.locator('#mk-assets .arow').first().click();
    await page.waitForSelector('#s10-asset.on', { timeout: 10000 });
    await page.waitForFunction(() => !/Loading|جارٍ/.test(document.getElementById('as-desc').textContent),
      null, { timeout: 10000 }).catch(() => {});
    ok('asset description is Arabic', /[؀-ۿ]/.test(await text('#as-desc')), (await text('#as-desc')).slice(0, 60));

    await page.click('#t-learn');
    await page.waitForSelector('#s2-hub.on', { timeout: 10000 });
    await page.waitForSelector('#lesson-nodes .node', { timeout: 10000 });
    ok('lesson topics are Arabic', /[؀-ۿ]/.test(await text('#lesson-nodes .node h4')),
      await text('#lesson-nodes .node h4'));
    ok('"why this path" is Arabic', /[؀-ۿ]/.test(await text('#hub-why')));
    await page.screenshot({ path: '/tmp/rr-arabic.png' });

    await page.evaluate(() => chooseLang('en'));
    await wait(600);
    ok('switching back to English restores LTR', await page.getAttribute('#app', 'dir') === 'ltr');
    await page.screenshot({ path: '/tmp/rr-english.png' });

    /* --------------------------------------------------- reset progress */
    section('Reset Progress');
    await page.evaluate(() => openSettings());
    await page.waitForSelector('#s9-settings.on', { timeout: 10000 });
    await page.evaluate(() => openResetModal());
    await page.waitForSelector('#resetOv.on', { timeout: 8000 });
    ok('reset confirmation modal opens', await page.locator('#resetOv').isVisible());
    await page.click('#resetOv .btn-gold');
    await page.waitForSelector('#s1-intro.on', { timeout: 15000 });
    ok('reset returns the user to the assessment intro', await screen() === 's1-intro', await screen());
    const afterReset = await page.evaluate(async () => {
      const r = await fetch('/api/users/profile', {
        headers: { authorization: 'Bearer ' + localStorage.getItem('rr_token') } });
      return (await r.json()).profile;
    });
    ok('XP reset to 0 in the database', afterReset.xp === 0, afterReset.xp);
    ok('virtual balance restored', afterReset.virtual_balance === afterReset.starting_balance,
      afterReset.virtual_balance);
    const afterResetPf = await page.evaluate(async () => {
      const r = await fetch('/api/portfolio', {
        headers: { authorization: 'Bearer ' + localStorage.getItem('rr_token') } });
      return (await r.json());
    });
    ok('holdings cleared by the reset', afterResetPf.holdings.length === 0, afterResetPf.holdings.length);

    /* ---------------------------------------- responsive & no dead ends */
    section('Responsive layout & console health');
    await page.setViewportSize({ width: 390, height: 844 });
    await wait(500);
    ok('mobile viewport: no horizontal page overflow',
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2),
      await page.evaluate(() => document.documentElement.scrollWidth + ' vs ' + window.innerWidth));
    // the tab bar is intentionally hidden on pre-app screens (splash, auth,
    // assessment); check it on an in-app screen
    await page.evaluate(() => openMarket());
    await page.waitForSelector('#s10-market.on', { timeout: 10000 });
    ok('mobile viewport: tab bar visible on an in-app screen', await page.locator('#tabbar').isVisible());
    ok('mobile viewport: market asset rows fit the frame',
      await page.evaluate(() => {
        const r = document.querySelector('#mk-assets .arow');
        const w = document.querySelector('.screen-wrap');
        return !r || !w || r.getBoundingClientRect().right <= w.getBoundingClientRect().right + 2;
      }));
    await page.screenshot({ path: '/tmp/rr-mobile.png' });
    await page.setViewportSize({ width: 1100, height: 1000 });
    await wait(300);

    // Ignored: (a) the Google Fonts CDN, which is unreachable from this sandbox
    // and for which the stylesheet already declares system-font fallbacks, and
    // (b) 4xx responses, which this suite deliberately provokes (over-budget BUY,
    // bad login, quantity 0). A 5xx would be a real defect and is NOT ignored.
    const realConsoleErrors = consoleErrors.filter(e =>
      !/favicon|fonts\.gstatic|fonts\.googleapis|ERR_TUNNEL_CONNECTION_FAILED|net::ERR_(NAME|INTERNET)/i.test(e) &&
      !/status of 4\d\d/i.test(e));
    ok('no unexpected console errors (5xx or script)', realConsoleErrors.length === 0,
      realConsoleErrors.slice(0, 3).join(' | '));
    ok('no 5xx server errors reached the browser',
      !consoleErrors.some(e => /status of 5\d\d/i.test(e)),
      consoleErrors.filter(e => /status of 5\d\d/i.test(e)).join(' | '));
    ok('no uncaught page errors for the whole run', pageErrors.length === 0,
      pageErrors.slice(0, 3).join(' | '));

    // every visible button/tab has a handler or is explicitly disabled
    const deadControls = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll('.screen.on button, .screen.on .tab, .screen.on .btn').forEach(el => {
        const hasHandler = el.getAttribute('onclick') || el.onclick ||
          (el.closest('[onclick]') !== null);
        if (!hasHandler && !el.disabled && el.offsetParent !== null) {
          out.push((el.id || el.className || el.tagName) + ':' + (el.textContent || '').trim().slice(0, 24));
        }
      });
      return out;
    });
    ok('no dead controls on the active screen', deadControls.length === 0, deadControls.join(' | '));

  } catch (err) {
    failed++;
    failures.push('RUNTIME: ' + err.message);
    console.log('\n✗ Test run threw: ' + err.message);
    try { await page.screenshot({ path: '/tmp/rr-ui-failure.png', fullPage: false }); console.log('  screenshot: /tmp/rr-ui-failure.png'); } catch (e) {}
  } finally {
    await browser.close();
  }

  console.log(`\n${'='.repeat(64)}`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failures.length) { console.log('\nFailures:'); failures.forEach(f => console.log(`  - ${f}`)); }
  if (consoleErrors.length) { console.log(`\nConsole errors seen (${consoleErrors.length}):`); consoleErrors.slice(0, 5).forEach(e => console.log('  ' + e.slice(0, 200))); }
  process.exit(failed ? 1 : 0);
})();
