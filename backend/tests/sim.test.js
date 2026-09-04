'use strict';
/**
 * Regression test for:
 *   [sim] tick failed: Cannot read properties of undefined (reading 'id')
 *
 * Cause: marketSimulationService.tick() indexed the result of eventTemplates()
 * without checking it was non-empty. With zero rows matching
 * `WHERE is_template`, `templates[…]` was undefined and `tpl.id` threw on
 * every tick, forever.
 *
 * Run with the database available:  node tests/sim.test.js
 * (Uses a transaction-free toggle and always restores is_template.)
 */
const { pool, query } = require('../src/config/database');
const sim = require('../src/services/marketSimulationService');

let passed = 0, failed = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; failures.push(name); console.log(`  ✗ ${name}${extra !== undefined ? ` → ${String(extra).slice(0, 200)}` : ''}`); }
}

(async () => {
  console.log(`Market simulation regression tests\n${'='.repeat(64)}`);
  let restored = false;
  try {
    const before = (await query('SELECT count(*)::int n FROM market_events WHERE is_template')).rows[0].n;
    ok('templates are seeded to begin with', before > 0, before);

    /* ---- the failure condition: no templates at all ---- */
    await query('UPDATE market_events SET is_template = FALSE');
    await query('UPDATE market_event_log SET active = FALSE');

    const priceBefore = (await query('SELECT price FROM assets ORDER BY id LIMIT 1')).rows[0].price;

    let threw = null;
    for (let i = 0; i < 5; i++) {
      // force the event-generation branch every time
      const prev = process.env.SIM_EVENT_CHANCE;
      process.env.SIM_EVENT_CHANCE = '1';
      try { await sim.tick({ allowGenerate: true }); }
      catch (e) { threw = e.message; }
      process.env.SIM_EVENT_CHANCE = prev;
    }
    ok('tick() no longer throws with zero event templates', threw === null, threw);

    const priceAfter = (await query('SELECT price FROM assets ORDER BY id LIMIT 1')).rows[0].price;
    ok('asset prices still move (simulation keeps running)', priceBefore !== priceAfter,
      `${priceBefore} → ${priceAfter}`);

    const status = await sim.status('en');
    ok('market status still reports open', status.is_open === true, status.status);
    ok('tick counter still advancing', status.tick > 0, status.tick);

    /* ---- restore and confirm normal operation ---- */
    await query('UPDATE market_events SET is_template = TRUE');
    restored = true;
    const templates = await sim.eventTemplates();
    ok('templates readable again after repair', templates.length > 0, templates.length);

    const ev = await sim.startEvent('recession');
    ok('an event can be started once templates exist', ev && ev.code === 'recession', ev && ev.code);
    const live = await sim.activeEvents();
    ok('the event is active', live.length === 1, live.length);

    /* ---- startEvent must fail loudly, not crash, with no templates ---- */
    await query('UPDATE market_events SET is_template = FALSE');
    restored = false;
    let apiErr = null;
    try { await sim.startEvent(); } catch (e) { apiErr = e; }
    ok('startEvent() raises a clean ApiError instead of a TypeError',
      !!apiErr && apiErr.name === 'ApiError' && !/undefined/.test(apiErr.message),
      apiErr && `${apiErr.name}: ${apiErr.message}`);

    await query('UPDATE market_events SET is_template = TRUE');
    restored = true;
  } catch (err) {
    failed++; failures.push('RUNTIME: ' + err.message);
    console.log('\n✗ Test run threw: ' + err.message);
  } finally {
    if (!restored) { try { await query('UPDATE market_events SET is_template = TRUE'); } catch (e) {} }
    await pool.end();
  }

  console.log(`\n${'='.repeat(64)}`);
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failures.length) { console.log('\nFailures:'); failures.forEach(f => console.log(`  - ${f}`)); }
  process.exit(failed ? 1 : 0);
})();
