'use strict';
/**
 * Risk & Rise — end-to-end REST API test suite.
 * Run the backend first, then:  node tests/api.test.js
 * Optional: BASE=http://localhost:4000 node tests/api.test.js
 */
const BASE = process.env.BASE || 'http://localhost:4000';

let passed = 0, failed = 0;
const failures = [];

function ok(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✗ ${name}${extra ? ` → ${JSON.stringify(extra).slice(0, 300)}` : ''}`); }
}
function section(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 58 - t.length))}`); }

async function api(method, path, { token, body, expect } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (expect !== undefined && res.status !== expect) {
    return { status: res.status, data, mismatch: true };
  }
  return { status: res.status, data };
}

const rnd = Math.random().toString(36).slice(2, 8);
const EMAIL = `tester_${rnd}@riskandrise.test`;
const EMAIL2 = `mate_${rnd}@riskandrise.test`;
const PASS = 'testpass123';

(async function run() {
  console.log(`Risk & Rise API tests → ${BASE}\n${'='.repeat(64)}`);

  /* ---------------------------------------------------------- health --- */
  section('Health & meta');
  {
    const h = await api('GET', '/health');
    ok('GET /health returns ok', h.status === 200 && h.data.status === 'ok', h.data);
    ok('database reported connected', h.data && h.data.database === 'connected', h.data);
    const idx = await api('GET', '/api');
    ok('GET /api lists endpoints', idx.status === 200 && Array.isArray(idx.data.endpoints), idx.data);
  }

  /* --------------------------------------------------------- auth ------ */
  section('Authentication');
  let token, userId, token2;
  {
    const bad = await api('POST', '/api/auth/register', { body: { email: 'not-an-email', password: 'x' } });
    ok('register rejects invalid email (400)', bad.status === 400, bad.data);

    const shortPw = await api('POST', '/api/auth/register', { body: { email: EMAIL, password: '123' } });
    ok('register rejects short password (400)', shortPw.status === 400, shortPw.data);

    const reg = await api('POST', '/api/auth/register', { body: { name: 'Test User', email: EMAIL, password: PASS } });
    ok('register creates account (201)', reg.status === 201 && !!reg.data.token, reg.data);
    token = reg.data && reg.data.token;
    userId = reg.data && reg.data.user && reg.data.user.id;
    ok('new profile has starting virtual balance',
      reg.data && reg.data.profile && Number(reg.data.profile.virtual_balance) > 0, reg.data && reg.data.profile);
    ok('password hash is never returned',
      JSON.stringify(reg.data).indexOf('password_hash') === -1);

    const dup = await api('POST', '/api/auth/register', { body: { email: EMAIL, password: PASS } });
    ok('duplicate email rejected (409)', dup.status === 409, dup.data);

    const wrong = await api('POST', '/api/auth/login', { body: { email: EMAIL, password: 'wrongpass' } });
    ok('wrong password rejected (401)', wrong.status === 401, wrong.data);

    const nouser = await api('POST', '/api/auth/login', { body: { email: `ghost_${rnd}@x.io`, password: PASS } });
    ok('unknown account rejected (401)', nouser.status === 401, nouser.data);

    const me = await api('GET', '/api/auth/me', { token });
    ok('GET /api/auth/me returns the user', me.status === 200 && me.data.user.email === EMAIL, me.data);

    const noTok = await api('GET', '/api/auth/me');
    ok('protected route without token → 401', noTok.status === 401, noTok.data);

    const badTok = await api('GET', '/api/auth/me', { token: 'garbage.token.value' });
    ok('protected route with bad token → 401', badTok.status === 401, badTok.data);

    const out = await api('POST', '/api/auth/logout', { token });
    ok('logout succeeds', out.status === 200, out.data);

    const again = await api('POST', '/api/auth/login', { body: { email: EMAIL, password: PASS } });
    ok('re-login after logout works', again.status === 200 && !!again.data.token, again.data);
    token = again.data.token;

    const reg2 = await api('POST', '/api/auth/register', { body: { name: 'Team Mate', email: EMAIL2, password: PASS } });
    token2 = reg2.data && reg2.data.token;
    ok('second test account created', reg2.status === 201 && !!token2);
  }

  /* ------------------------------------------------------- profile ---- */
  section('Profile persistence');
  {
    const p = await api('GET', '/api/users/profile', { token });
    ok('GET /api/users/profile works', p.status === 200 && p.data.profile.user_id === userId, p.data);

    const upd = await api('PUT', '/api/users/profile', {
      token, body: { preferred_language: 'ar', investment_experience: 'intermediate', name: 'Renamed Tester' }
    });
    ok('PUT /api/users/profile updates fields',
      upd.status === 200 && upd.data.profile.preferred_language === 'ar'
      && upd.data.profile.investment_experience === 'intermediate', upd.data);

    const reread = await api('GET', '/api/users/profile', { token });
    ok('profile change persisted in PostgreSQL',
      reread.data.profile.preferred_language === 'ar' && reread.data.profile.name === 'Renamed Tester', reread.data);

    await api('PUT', '/api/users/profile', { token, body: { preferred_language: 'en' } });
  }

  /* ---------------------------------------------------- assessment ---- */
  section('Assessment');
  let questions = [];
  {
    const q = await api('GET', '/api/assessment/questions?lang=en');
    questions = (q.data && q.data.questions) || [];
    ok('questions load', q.status === 200 && questions.length >= 6, q.data);
    ok('question options carry no scoring weights (server-side scoring)',
      questions.length > 0 && questions[0].options.every(o => o.weight === undefined));

    const qAr = await api('GET', '/api/assessment/questions?lang=ar');
    ok('Arabic questions differ from English',
      qAr.data.questions[0].question !== questions[0].question, qAr.data.questions[0]);

    const chk = await api('POST', '/api/assessment/check', {
      body: { question_id: questions[0].id, answer: 'C', lang: 'en' } });
    ok('per-answer check returns feedback', chk.status === 200 && typeof chk.data.is_correct === 'boolean', chk.data);

    const partial = await api('POST', '/api/assessment/submit', {
      token, body: { answers: [{ question_id: questions[0].id, answer: 'A' }] } });
    ok('incomplete submission rejected (400)', partial.status === 400, partial.data);

    // "aggressive / knowledgeable" answer set → should classify differently from all-defensive
    const strong = questions.map(q2 => ({ question_id: q2.id, answer: { 1: 'C', 2: 'A', 3: 'D', 4: 'B', 5: 'D', 6: 'D' }[q2.position] }));
    const sub = await api('POST', '/api/assessment/submit', { token, body: { answers: strong, lang: 'en' } });
    ok('assessment submits (201)', sub.status === 201, sub.data);
    ok('score is calculated 0-100',
      sub.data.result && sub.data.result.score >= 0 && sub.data.result.score <= 100, sub.data.result);
    ok('risk profile classified',
      ['conservative', 'moderate', 'aggressive'].includes(sub.data.result.risk_profile), sub.data.result);
    ok('investor tier classified',
      ['Beginner', 'Intermediate', 'Advanced'].includes(sub.data.result.investment_profile), sub.data.result);
    ok('personalised journey returned (5 lessons)',
      Array.isArray(sub.data.result.journey) && sub.data.result.journey.length === 5, sub.data.result);
    ok('assessment unlocked the Risk Explorer achievement',
      (sub.data.achievements_unlocked || []).some(a => a.code === 'assessment_complete'), sub.data.achievements_unlocked);

    const got = await api('GET', '/api/assessment/result?lang=en', { token });
    ok('result retrieved from database', got.status === 200 && got.data.result.score === sub.data.result.score, got.data);
    ok('answers persisted', Array.isArray(got.data.answers) && got.data.answers.length === questions.length, got.data.answers);

    // a fully conservative answer set must classify lower on risk
    const timid = questions.map(q2 => ({ question_id: q2.id, answer: { 1: 'D', 2: 'C', 3: 'B', 4: 'D', 5: 'A', 6: 'B' }[q2.position] }));
    const sub2 = await api('POST', '/api/assessment/submit', { token: token2, body: { answers: timid } });
    ok('a risk-averse answer set classifies as conservative',
      sub2.data.result.risk_profile === 'conservative', sub2.data.result);

    const noAuth = await api('POST', '/api/assessment/submit', { body: { answers: strong } });
    ok('assessment submit requires auth (401)', noAuth.status === 401, noAuth.data);
  }

  /* -------------------------------------------------------- assets ---- */
  section('Assets');
  let assets = [];
  {
    const a = await api('GET', '/api/assets?lang=en');
    assets = (a.data && a.data.assets) || [];
    ok('assets load', a.status === 200 && assets.length >= 7, a.data);
    const types = new Set(assets.map(x => x.type));
    ok('all required asset types present',
      ['stocks', 'real_estate', 'gold', 'energy', 'sukuk', 'bonds', 'funds'].every(t => types.has(t)), [...types]);

    const one = await api('GET', `/api/assets/${assets[0].id}`);
    ok('asset detail works', one.status === 200 && one.data.asset.id === assets[0].id, one.data);

    const missing = await api('GET', '/api/assets/999999');
    ok('unknown asset → 404', missing.status === 404, missing.data);

    const ar = await api('GET', `/api/assets/${assets[0].id}?lang=ar`);
    ok('asset detail localises to Arabic', ar.data.asset.name === assets[0].name_ar, ar.data.asset);
  }

  /* ----------------------------------------------------- portfolio ---- */
  section('Portfolio · BUY / SELL / atomicity');
  const stock = assets.find(a => a.type === 'stocks');
  const gold = assets.find(a => a.type === 'gold');
  const sukuk = assets.find(a => a.type === 'sukuk');
  const bond = assets.find(a => a.type === 'bonds');
  {
    const empty = await api('GET', '/api/portfolio', { token });
    ok('empty portfolio loads', empty.status === 200 && empty.data.holdings.length === 0, empty.data);
    const startBalance = empty.data.virtual_balance;
    ok('virtual balance is the starting balance', startBalance === empty.data.starting_balance);

    const badQty = await api('POST', '/api/portfolio/buy', { token, body: { asset_id: stock.id, quantity: 0 } });
    ok('BUY with quantity 0 rejected (400)', badQty.status === 400, badQty.data);

    const negQty = await api('POST', '/api/portfolio/buy', { token, body: { asset_id: stock.id, quantity: -5 } });
    ok('BUY with negative quantity rejected (400)', negQty.status === 400, negQty.data);

    const badAsset = await api('POST', '/api/portfolio/buy', { token, body: { asset_id: 999999, quantity: 1 } });
    ok('BUY on unknown asset rejected (404)', badAsset.status === 404, badAsset.data);

    const tooMuch = await api('POST', '/api/portfolio/buy', { token, body: { asset_id: stock.id, quantity: 100000 } });
    ok('BUY beyond balance rejected (422 INSUFFICIENT_FUNDS)',
      tooMuch.status === 422 && tooMuch.data.error.code === 'INSUFFICIENT_FUNDS', tooMuch.data);

    const afterFail = await api('GET', '/api/portfolio', { token });
    ok('failed BUY left balance untouched (rollback)',
      afterFail.data.virtual_balance === startBalance && afterFail.data.holdings.length === 0, afterFail.data);

    const buy1 = await api('POST', '/api/portfolio/buy', { token, body: { asset_id: stock.id, quantity: 50 } });
    ok('BUY succeeds (201)', buy1.status === 201 && buy1.data.ok, buy1.data);
    const cost1 = buy1.data.transaction.total;
    ok('balance decreased by exactly the order total',
      Math.abs(buy1.data.virtual_balance - (startBalance - cost1)) < 0.02,
      { start: startBalance, cost: cost1, now: buy1.data.virtual_balance });
    ok('holding created with correct quantity', buy1.data.holding.quantity === 50, buy1.data.holding);
    ok('first-investment achievement unlocked',
      (buy1.data.achievements_unlocked || []).some(a => a.code === 'first_investment'), buy1.data.achievements_unlocked);

    const buy2 = await api('POST', '/api/portfolio/buy', { token, body: { asset_id: stock.id, quantity: 50 } });
    ok('second BUY of same asset succeeds', buy2.status === 201, buy2.data);
    ok('quantity accumulated to 100', buy2.data.holding.quantity === 100, buy2.data.holding);
    const expectedAvg = (cost1 + buy2.data.transaction.total) / 100;
    ok('average purchase price recalculated correctly',
      Math.abs(buy2.data.holding.average_price - expectedAvg) < 0.01,
      { got: buy2.data.holding.average_price, expected: expectedAvg });

    await api('POST', '/api/portfolio/buy', { token, body: { asset_id: gold.id, quantity: 20 } });
    await api('POST', '/api/portfolio/buy', { token, body: { asset_id: sukuk.id, quantity: 30 } });
    const diversify = await api('POST', '/api/portfolio/buy', { token, body: { asset_id: bond.id, quantity: 25 } });
    ok('diversification-master achievement unlocked at 4 asset types',
      (diversify.data.achievements_unlocked || []).some(a => a.code === 'diversification_master'),
      diversify.data.achievements_unlocked);

    const p = await api('GET', '/api/portfolio?lang=en', { token });
    ok('portfolio shows 4 holdings', p.data.holdings.length === 4, p.data.holdings.map(h => h.symbol));
    ok('net worth = cash + holdings value',
      Math.abs(p.data.net_worth - (p.data.cash + p.data.holdings_value)) < 0.02, p.data);
    ok('every holding reports current value and P/L',
      p.data.holdings.every(h => typeof h.current_value === 'number' && typeof h.profit_loss === 'number'));
    ok('diversification score computed', typeof p.data.diversification_score === 'number' && p.data.diversification_score > 0, p.data.diversification_score);

    const sellTooMuch = await api('POST', '/api/portfolio/sell', { token, body: { asset_id: stock.id, quantity: 5000 } });
    ok('SELL more than held rejected (422 INSUFFICIENT_QUANTITY)',
      sellTooMuch.status === 422 && sellTooMuch.data.error.code === 'INSUFFICIENT_QUANTITY', sellTooMuch.data);

    const notHeld = assets.find(a => !['stocks', 'gold', 'sukuk', 'bonds'].includes(a.type));
    const sellNone = await api('POST', '/api/portfolio/sell', { token, body: { asset_id: notHeld.id, quantity: 1 } });
    ok('SELL of an unheld asset rejected (422 NO_HOLDING)',
      sellNone.status === 422 && sellNone.data.error.code === 'NO_HOLDING', sellNone.data);

    const beforeSell = await api('GET', '/api/portfolio', { token });
    const sell = await api('POST', '/api/portfolio/sell', { token, body: { asset_id: stock.id, quantity: 40 } });
    ok('SELL succeeds (201)', sell.status === 201, sell.data);
    ok('SELL increased the cash balance', sell.data.virtual_balance > beforeSell.data.virtual_balance, {
      before: beforeSell.data.virtual_balance, after: sell.data.virtual_balance });
    ok('holding reduced to 60', sell.data.holding.quantity === 60, sell.data.holding);
    ok('realized P/L recorded on the SELL', typeof sell.data.transaction.realized_pl === 'number', sell.data.transaction);

    const sellAll = await api('POST', '/api/portfolio/sell', { token, body: { asset_id: gold.id, quantity: 20 } });
    ok('selling the full position works', sellAll.status === 201 && sellAll.data.holding.quantity === 0, sellAll.data);
    const p2 = await api('GET', '/api/portfolio', { token });
    ok('fully-sold asset drops out of holdings',
      !p2.data.holdings.some(h => h.asset_id === gold.id), p2.data.holdings.map(h => h.symbol));

    const perf = await api('GET', '/api/portfolio/performance', { token });
    ok('performance endpoint works',
      perf.status === 200 && typeof perf.data.total_profit_loss === 'number', perf.data);
    ok('performance counts trades', perf.data.trades >= 6, perf.data.trades);
  }

  /* -------------------------------------------------- transactions ---- */
  section('Transactions');
  {
    const tx = await api('GET', '/api/transactions', { token });
    ok('transactions persisted and listed', tx.status === 200 && tx.data.total >= 6, tx.data.total);
    ok('transaction rows carry type, quantity, price, total',
      tx.data.transactions.every(t => t.type && t.quantity > 0 && t.price > 0 && t.total > 0));
    const buys = await api('GET', '/api/transactions?type=BUY', { token });
    ok('filtering by type works', buys.data.transactions.every(t => t.type === 'BUY'));
    const other = await api('GET', '/api/transactions', { token: token2 });
    ok('a user only sees their own transactions', other.data.total === 0, other.data.total);
  }

  /* -------------------------------------------------------- market ---- */
  section('Market simulation & events');
  {
    const st = await api('GET', '/api/market/status?lang=en');
    ok('market status loads', st.status === 200 && st.data.is_open === true, st.data);
    ok('status exposes tick counter', typeof st.data.tick === 'number', st.data.tick);

    const ev = await api('GET', '/api/market/events?lang=en');
    ok('event catalogue loads from the database',
      ev.status === 200 && ev.data.catalogue.length >= 10, ev.data.catalogue && ev.data.catalogue.length);
    ok('event catalogue includes required scenarios',
      ['rate_hike', 'rate_cut', 'inflation_surge', 'recession', 'economic_growth', 'oil_spike', 'oil_slump',
        'banking_stress', 'market_recovery', 'volatility_spike']
        .every(c => ev.data.catalogue.some(e => e.code === c)));
    ok('events are bilingual', ev.data.catalogue[0].name_ar && ev.data.catalogue[0].name_ar !== ev.data.catalogue[0].name_en);

    const before = await api('GET', '/api/portfolio', { token });
    const pricesBefore = Object.fromEntries((await api('GET', '/api/assets')).data.assets.map(a => [a.id, a.price]));

    const trig = await api('POST', '/api/market/events/trigger', { token, body: { code: 'recession' } });
    ok('market event can be triggered (201)', trig.status === 201 && trig.data.event.code === 'recession', trig.data);
    ok('triggered event is active with a duration',
      trig.data.event.active && trig.data.event.seconds_remaining > 0, trig.data.event);

    const pricesAfter = Object.fromEntries((await api('GET', '/api/assets')).data.assets.map(a => [a.id, a.price]));
    const changed = Object.keys(pricesBefore).filter(id => pricesBefore[id] !== pricesAfter[id]);
    ok('asset prices changed after the event', changed.length > 0, { changed: changed.length });

    const stockAsset = assets.find(a => a.type === 'stocks');
    ok('a recession pushed the equity basket down',
      pricesAfter[stockAsset.id] < pricesBefore[stockAsset.id],
      { before: pricesBefore[stockAsset.id], after: pricesAfter[stockAsset.id] });
    const goldAsset = assets.find(a => a.type === 'gold');
    ok('a recession pushed gold up (safe haven)',
      pricesAfter[goldAsset.id] > pricesBefore[goldAsset.id],
      { before: pricesBefore[goldAsset.id], after: pricesAfter[goldAsset.id] });

    const after = await api('GET', '/api/portfolio', { token });
    ok('portfolio value reacted to the event',
      after.data.holdings_value !== before.data.holdings_value,
      { before: before.data.holdings_value, after: after.data.holdings_value });
    ok('profit/loss recomputed from backend prices',
      typeof after.data.total_profit_loss === 'number' && after.data.total_profit_loss !== before.data.total_profit_loss);

    const liveStatus = await api('GET', '/api/market/status?lang=ar');
    ok('active event surfaced in status, localised',
      liveStatus.data.active_event && liveStatus.data.active_event.name === liveStatus.data.active_event.name_ar,
      liveStatus.data.active_event);

    const bogus = await api('POST', '/api/market/events/trigger', { token, body: { code: 'no_such_event' } });
    ok('unknown event code → 404', bogus.status === 404, bogus.data);

    const tickBefore = (await api('GET', '/api/market/status')).data.tick;
    await api('POST', '/api/market/tick', { token });
    const tickAfter = (await api('GET', '/api/market/status')).data.tick;
    ok('manual tick advances the simulation', tickAfter > tickBefore, { tickBefore, tickAfter });

    const hist = await api('GET', `/api/assets/${stockAsset.id}?points=20`);
    ok('price history recorded', Array.isArray(hist.data.history) && hist.data.history.length > 0, hist.data.history && hist.data.history.length);
  }

  /* ------------------------------------------------------ learning ---- */
  section('Learning');
  let lessonId;
  {
    const l = await api('GET', '/api/learning?lang=en', { token });
    ok('lessons load', l.status === 200 && l.data.lessons.length >= 13, l.data.lessons && l.data.lessons.length);
    ok('journey is personalised to 5 lessons', l.data.journey.length === 5, l.data.journey.map(x => x.slug));
    ok('required topics are present',
      ['stocks', 'bonds-sukuk', 'real-estate', 'gold', 'funds', 'inflation-rates', 'market-cycles', 'portfolio-management']
        .every(s => l.data.lessons.some(x => x.slug === s)));

    lessonId = l.data.journey[0].id;
    const d = await api('GET', `/api/learning/${lessonId}?lang=en`, { token });
    ok('lesson detail loads with quiz', d.status === 200 && d.data.quiz.length > 0, d.data);

    const dAr = await api('GET', `/api/learning/${lessonId}?lang=ar`, { token });
    ok('lesson detail localises to Arabic', dAr.data.body !== d.data.body, { en: d.data.body.slice(0, 40), ar: dAr.data.body.slice(0, 40) });

    const badAlloc = await api('POST', `/api/learning/${lessonId}/complete`, {
      token, body: { allocation: { stocks: 50, bonds: 20, gold: 10 } } });
    ok('completion rejects an allocation that is not 100% (422)', badAlloc.status === 422, badAlloc.data);

    const beforeXp = (await api('GET', '/api/users/profile', { token })).data.profile.xp;
    const done = await api('POST', `/api/learning/${lessonId}/complete`, {
      token, body: { quiz_correct: true, allocation: { stocks: 60, bonds: 25, gold: 15 } } });
    ok('lesson completes (200)', done.status === 200 && done.data.completed, done.data);
    ok('XP awarded on completion', done.data.xp > beforeXp, { beforeXp, after: done.data.xp });
    ok('coins awarded on completion', done.data.coins_awarded > 0, done.data);
    ok('first-lesson achievement unlocked',
      (done.data.achievements_unlocked || []).some(a => a.code === 'first_lesson'), done.data.achievements_unlocked);
    ok('streak tracked server-side', done.data.streak >= 1, done.data.streak);

    const again = await api('POST', `/api/learning/${lessonId}/complete`, { token, body: { quiz_correct: true } });
    ok('repeating a lesson does not pay XP twice',
      again.data.xp_awarded === 0 && again.data.first_completion === false, again.data);

    const prog = await api('GET', '/api/learning/progress', { token });
    ok('progress persisted in PostgreSQL', prog.data.completed >= 1, prog.data);

    const unknown = await api('GET', '/api/learning/999999', { token });
    ok('unknown lesson → 404', unknown.status === 404, unknown.data);
  }

  /* -------------------------------------------- crises and scenarios -- */
  section('Historical crises & AI scenarios');
  {
    const c = await api('GET', '/api/crises', { token });
    ok('crises load from the database', c.status === 200 && c.data.crises.length === 3, c.data.count);

    const bad = await api('POST', `/api/crises/${c.data.crises[0].id}/decide`, { token, body: { choice: 'nonsense' } });
    ok('invalid crisis choice rejected (400)', bad.status === 400, bad.data);

    let last;
    for (const cr of c.data.crises) {
      last = await api('POST', `/api/crises/${cr.id}/decide`, { token, body: { choice: 'hold' } });
    }
    ok('crisis decisions persist and award XP', last.status === 200 && last.data.xp_awarded === 120, last.data);
    ok('all crises completed unlocks the simulation gate', last.data.all_completed === true, last.data);
    ok('crisis-survivor achievement path works',
      (await api('GET', '/api/achievements/user', { token })).data.unlocked.some(a => a.code === 'crisis_survivor'));

    const s = await api('GET', '/api/scenarios', { token });
    ok('AI scenarios load', s.status === 200 && s.data.scenarios.length === 8, s.data.count);
    const dec = await api('POST', `/api/scenarios/${s.data.scenarios[0].id}/decide`, { token, body: { option_index: 1 } });
    ok('scenario decision persists with mentor feedback',
      dec.status === 200 && dec.data.outcome && dec.data.outcome.mentor, dec.data);
    const badOpt = await api('POST', `/api/scenarios/${s.data.scenarios[0].id}/decide`, { token, body: { option_index: 99 } });
    ok('invalid scenario option rejected (400)', badOpt.status === 400, badOpt.data);

    const ins = await api('GET', '/api/insights?lang=en', { token });
    ok('coach insights aggregate real activity',
      ins.status === 200 && ins.data.decisions > 0 && ins.data.strength, ins.data);
  }

  /* -------------------------------------------------- gamification ---- */
  section('Gamification');
  {
    const r = await api('GET', '/api/rewards?lang=en', { token });
    ok('rewards load', r.status === 200 && r.data.challenges.length >= 3, r.data);
    ok('milestones load', r.data.milestones.length >= 5, r.data.milestones && r.data.milestones.length);

    const acc = await api('POST', '/api/rewards/daily_lesson/accept', { token });
    ok('challenge can be accepted', acc.status === 200 && acc.data.accepted, acc.data);

    const beforeXp = (await api('GET', '/api/users/profile', { token })).data.profile.xp;
    const prog = await api('POST', '/api/rewards/daily_lesson/progress', { token, body: { increment: 1 } });
    ok('challenge completes and pays out',
      prog.data.result && prog.data.result.completed === true, prog.data.result);
    const afterXp = (await api('GET', '/api/users/profile', { token })).data.profile.xp;
    ok('challenge XP credited', afterXp === beforeXp + 50, { beforeXp, afterXp });

    const again = await api('POST', '/api/rewards/daily_lesson/progress', { token, body: { increment: 1 } });
    ok('a completed challenge does not pay twice', again.data.result === null, again.data);

    const ach = await api('GET', '/api/achievements?lang=en', { token });
    ok('achievements list with progress', ach.status === 200 && ach.data.achievements.length >= 8, ach.data);
    const mine = await api('GET', '/api/achievements/user', { token });
    ok('user achievements split unlocked/locked',
      mine.data.unlocked.length >= 3 && Array.isArray(mine.data.locked), {
        unlocked: mine.data.unlocked.map(a => a.code) });

    const lb = await api('GET', '/api/leaderboard', { token });
    ok('leaderboard ranks players by XP',
      lb.status === 200 && lb.data.players.length >= 2 && lb.data.players[0].rank === 1, lb.data.players && lb.data.players.slice(0, 2));

    const bogus = await api('POST', '/api/rewards/nope/accept', { token });
    ok('unknown challenge → 404', bogus.status === 404, bogus.data);
  }

  /* --------------------------------------------------------- teams ---- */
  section('Teams / community');
  let teamId;
  {
    const list0 = await api('GET', '/api/teams', { token });
    ok('teams list loads with sample teams', list0.status === 200 && list0.data.teams.length >= 4, list0.data.count);
    ok('sample teams are flagged as illustrative', list0.data.teams.every(t => typeof t.is_sample === 'boolean'));

    const name = `Test Squad ${rnd}`;
    const created = await api('POST', '/api/teams', { token, body: { name, description: 'API test team' } });
    ok('team created (201)', created.status === 201 && created.data.team.name === name, created.data);
    teamId = created.data.team.id;
    ok('creator is a member and owner',
      created.data.team.members === 1 && created.data.team.member_list[0].role === 'owner', created.data.team);

    const dupName = await api('POST', '/api/teams', { token: token2, body: { name } });
    ok('duplicate team name rejected (409)', dupName.status === 409, dupName.data);

    const secondTeam = await api('POST', '/api/teams', { token, body: { name: `Other ${rnd}` } });
    ok('a user already in a team cannot create another (409)', secondTeam.status === 409, secondTeam.data);

    const joined = await api('POST', `/api/teams/${teamId}/join`, { token: token2 });
    ok('second user joins the team', joined.status === 200 && joined.data.team.members === 2, joined.data.team);

    const joinAgain = await api('POST', `/api/teams/${teamId}/join`, { token: token2 });
    ok('duplicate membership prevented (409)', joinAgain.status === 409, joinAgain.data);

    const sample = list0.data.teams.find(t => t.is_sample);
    const joinSample = await api('POST', `/api/teams/${sample.id}/join`, { token: token2 });
    ok('sample teams cannot be joined (403)', joinSample.status === 403, joinSample.data);

    const detail = await api('GET', `/api/teams/${teamId}`, { token });
    ok('team detail lists members', detail.data.team.member_list.length === 2, detail.data.team.member_list);
    ok('team score computed from member activity', typeof detail.data.team.score === 'number' && detail.data.team.score > 0, detail.data.team.score);

    const lb = await api('GET', '/api/teams/leaderboard?lang=en', { token });
    ok('team leaderboard ranks by Strategic Score',
      lb.status === 200 && lb.data.teams[0].rank === 1 && typeof lb.data.why === 'string', lb.data.best);
    ok('leaderboard weights keep profit at 10%', lb.data.weights.profit === 0.10, lb.data.weights);

    const notMember = await api('POST', `/api/teams/${teamId}/leave`, {
      token: (await api('POST', '/api/auth/register', {
        body: { email: `third_${rnd}@riskandrise.test`, password: PASS } })).data.token });
    ok('leaving a team you are not in → 400', notMember.status === 400, notMember.data);

    const left = await api('POST', `/api/teams/${teamId}/leave`, { token: token2 });
    ok('member can leave', left.status === 200 && left.data.left, left.data);
    const after = await api('GET', `/api/teams/${teamId}`, { token });
    ok('membership removal persisted', after.data.team.members === 1, after.data.team);
  }

  /* ------------------------------------------------------ AI coach ---- */
  section('AI Coach');
  {
    const sug = await api('GET', '/api/ai/suggestions?lang=en', { token });
    ok('suggestions load', sug.status === 200 && sug.data.suggestions.length > 0, sug.data);
    ok('coach reports its mode', ['ai', 'fallback'].includes(sug.data.mode), sug.data.mode);

    const en = await api('POST', '/api/ai/coach', { token, body: { question: 'Why did my portfolio change?', lang: 'en' } });
    ok('English coach answer returned', en.status === 200 && en.data.answer.length > 20, en.data);
    ok('answer is grounded in the user context',
      en.data.context_used && en.data.context_used.holdings >= 1, en.data.context_used);
    ok('answer carries the educational disclaimer',
      en.data.is_licensed_advice === false && /not financial advice/i.test(en.data.disclaimer), en.data.disclaimer);

    const ar = await api('POST', '/api/ai/coach', { token, body: { question: 'ما الفرق بين المخاطرة والعائد؟', lang: 'ar' } });
    ok('Arabic coach answer returned', ar.status === 200 && /[؀-ۿ]/.test(ar.data.answer), ar.data.answer);

    const empty = await api('POST', '/api/ai/coach', { token, body: { question: '   ' } });
    ok('empty question rejected (400)', empty.status === 400, empty.data);

    const long = await api('POST', '/api/ai/coach', { token, body: { question: 'x'.repeat(3000) } });
    ok('over-long question rejected (400)', long.status === 400, long.data);

    const noAuth = await api('POST', '/api/ai/coach', { body: { question: 'hello' } });
    ok('coach requires authentication (401)', noAuth.status === 401, noAuth.data);

    const hist = await api('GET', '/api/ai/history', { token });
    ok('coach conversation persisted', hist.data.messages.length >= 2, hist.data.messages && hist.data.messages.length);

    const leaked = JSON.stringify(en.data) + JSON.stringify(sug.data);
    ok('no API key ever appears in a coach response', !/AI_API_KEY|sk-ant|sk-proj|api[_-]?key["\s:]/i.test(leaked));
  }

  /* ------------------------------------------------- cross-device ----- */
  section('Cross-device persistence');
  {
    const fresh = await api('POST', '/api/auth/login', { body: { email: EMAIL, password: PASS } });
    const t = fresh.data.token;
    const p = await api('GET', '/api/portfolio', { token: t });
    const l = await api('GET', '/api/learning/progress', { token: t });
    const a = await api('GET', '/api/assessment/result', { token: t });
    ok('a brand-new session sees the same portfolio', p.data.holdings.length >= 2, p.data.holdings.map(h => h.symbol));
    ok('a brand-new session sees the same learning progress', l.data.completed >= 1, l.data.completed);
    ok('a brand-new session sees the same assessment result', a.status === 200 && a.data.result.score >= 0, a.data.result && a.data.result.score);
    ok('XP and coins persisted', fresh.data.profile.xp > 0 && fresh.data.profile.coins > 0, fresh.data.profile);
  }

  /* ----------------------------------------------- error handling ----- */
  section('Error handling & security');
  {
    const nf = await api('GET', '/api/does-not-exist');
    ok('unknown API route → 404 JSON', nf.status === 404 && nf.data.error, nf.data);
    ok('no stack traces leaked', !/at .*\(.*:\d+:\d+\)/.test(JSON.stringify(nf.data)));

    const sqlish = await api('POST', '/api/auth/login', { body: { email: "a' OR '1'='1", password: "x' OR '1'='1" } });
    ok('SQL-injection style login is rejected safely', sqlish.status >= 400 && sqlish.status < 500, sqlish.data);
    ok('no SQL text leaked in errors', !/SELECT |INSERT |pg_|syntax error/i.test(JSON.stringify(sqlish.data)));

    const badJson = await fetch(BASE + '/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{ bad json' });
    ok('malformed JSON → 4xx, not a crash', badJson.status >= 400 && badJson.status < 500, badJson.status);

    const health = await api('GET', '/health');
    ok('server still healthy after the error tests', health.data.status === 'ok');
  }

  /* ------------------------------------------------------- summary ---- */
  console.log(`\n${'='.repeat(64)}`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failed) { console.log('\nFailures:'); failures.forEach(f => console.log(`  - ${f}`)); }
  process.exit(failed ? 1 : 0);
})().catch(err => {
  console.error('\nTest runner crashed:', err);
  process.exit(1);
});
