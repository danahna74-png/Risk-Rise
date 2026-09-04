'use strict';
/**
 * marketSimulationService
 * ----------------------------------------------------------------------------
 * The backend is the single source of truth for the simulated market:
 *   • simulation state (tick counter, open/closed)
 *   • dynamic asset prices (drift + volatility noise + event impact)
 *   • market event generation, duration and expiry
 *   • the price history used for charts
 *
 * VIRTUAL MONEY ONLY. Nothing here connects to a real financial system, and no
 * figure produced here is real market data.
 */
const { query, withTransaction } = require('../config/database');
const env = require('../config/env');
const { price: rprice, pct } = require('../utils/money');
const ApiError = require('../utils/ApiError');

const TICK_MS = Math.max(5, env.SIM_TICK_SECONDS) * 1000;
const TICKS_PER_YEAR = (365 * 24 * 3600) / Math.max(5, env.SIM_TICK_SECONDS);

let timer = null;
let running = false;

/**
 * Log a given operational warning once per process instead of on every tick,
 * so a misconfiguration is visible without flooding the console.
 */
const warned = new Set();
function warnOnce(key, message) {
  if (warned.has(key)) return;
  warned.add(key);
  // eslint-disable-next-line no-console
  console.warn(`[sim] ${message}`);
}

/* ------------------------------------------------------------------ state -- */

async function getState() {
  const { rows } = await query('SELECT tick, status, last_tick_at FROM market_state WHERE id = 1');
  return rows[0];
}

async function setStatus(status) {
  await query('UPDATE market_state SET status = $1 WHERE id = 1', [status]);
  return getState();
}

/* ------------------------------------------------------------------ events -- */

async function activeEvents(client) {
  const q = client ? client.query.bind(client) : query;
  const { rows } = await q(
    `SELECT l.id AS log_id, l.start_time, l.end_time, l.active,
            e.id AS event_id, e.code, e.name_en, e.name_ar, e.description_en, e.description_ar,
            e.severity, e.affected_asset_types, e.price_impact, e.duration_seconds, e.icon
       FROM market_event_log l
       JOIN market_events e ON e.id = l.event_id
      WHERE l.active AND l.end_time > now()
      ORDER BY l.start_time DESC`
  );
  return rows;
}

async function recentEvents(limit = 12) {
  const { rows } = await query(
    `SELECT l.id AS log_id, l.start_time, l.end_time, l.active,
            e.id AS event_id, e.code, e.name_en, e.name_ar, e.description_en, e.description_ar,
            e.severity, e.affected_asset_types, e.price_impact, e.duration_seconds, e.icon
       FROM market_event_log l
       JOIN market_events e ON e.id = l.event_id
      ORDER BY l.start_time DESC
      LIMIT $1`,
    [Math.min(Number(limit) || 12, 50)]
  );
  return rows;
}

/** Templates available to the generator / manual trigger. */
async function eventTemplates() {
  const { rows } = await query(
    `SELECT id, code, name_en, name_ar, description_en, description_ar, severity,
            affected_asset_types, price_impact, duration_seconds, icon
       FROM market_events WHERE is_template ORDER BY id`);
  return rows;
}

function presentEvent(e, lang = 'en') {
  if (!e) return null;
  const now = Date.now();
  const end = e.end_time ? new Date(e.end_time).getTime() : null;
  return {
    id: e.event_id || e.id,
    log_id: e.log_id || null,
    code: e.code,
    name: lang === 'ar' ? e.name_ar : e.name_en,
    name_en: e.name_en,
    name_ar: e.name_ar,
    description: lang === 'ar' ? e.description_ar : e.description_en,
    description_en: e.description_en,
    description_ar: e.description_ar,
    severity: e.severity,
    icon: e.icon,
    affected_asset_types: e.affected_asset_types,
    price_impact: e.price_impact,
    duration_seconds: e.duration_seconds,
    start_time: e.start_time || null,
    end_time: e.end_time || null,
    active: !!e.active && end !== null && end > now,
    seconds_remaining: end ? Math.max(0, Math.round((end - now) / 1000)) : 0
  };
}

/**
 * Start a market event. `code` picks a specific template; otherwise one is
 * chosen at random. Immediately runs a tick so the price effect is visible.
 */
async function startEvent(code) {
  const templates = await eventTemplates();
  if (!templates.length) throw ApiError.internal('No market event templates are configured.');
  let tpl;
  if (code) {
    tpl = templates.find(t => t.code === code);
    if (!tpl) throw ApiError.notFound(`No market event named "${code}".`, 'EVENT_NOT_FOUND');
  } else {
    tpl = templates[Math.floor(Math.random() * templates.length)];
  }

  await query('UPDATE market_event_log SET active = FALSE WHERE active');
  const { rows } = await query(
    `INSERT INTO market_event_log (event_id, start_time, end_time, active)
     VALUES ($1, now(), now() + ($2 || ' seconds')::interval, TRUE)
     RETURNING id, start_time, end_time`,
    [tpl.id, String(tpl.duration_seconds)]
  );
  await query('UPDATE market_events SET active = TRUE, start_time = $2, end_time = $3 WHERE id = $1',
    [tpl.id, rows[0].start_time, rows[0].end_time]);

  await tick();                    // apply the first slice of the impact now
  const [live] = await activeEvents();
  return live || null;
}

async function expireEvents() {
  const { rowCount } = await query(
    `UPDATE market_event_log SET active = FALSE WHERE active AND end_time <= now()`);
  if (rowCount) {
    await query(`UPDATE market_events e SET active = FALSE
                  WHERE active AND NOT EXISTS (
                    SELECT 1 FROM market_event_log l WHERE l.event_id = e.id AND l.active)`);
  }
  return rowCount;
}

/* ------------------------------------------------------------------- prices -- */

/** Box–Muller standard normal. */
function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * One simulation step:
 *   1. expire finished events
 *   2. maybe generate a new event
 *   3. re-price every asset  (drift + noise + this tick's slice of any event)
 *   4. write price history and bump the tick counter
 */
async function tick({ allowGenerate = false } = {}) {
  await expireEvents();

  let live = await activeEvents();
  if (allowGenerate && !live.length && Math.random() < env.SIM_EVENT_CHANCE) {
    const templates = await eventTemplates();

    // Guard: with no seeded templates this used to index an empty array and
    // throw "Cannot read properties of undefined (reading 'id')" on every tick.
    // Skip event generation instead, and say once exactly how to fix it.
    if (!templates.length) {
      warnOnce('no-event-templates',
        'no market event templates found (SELECT count(*) FROM market_events WHERE is_template → 0). ' +
        'Price movement continues, but no market events will be generated. ' +
        'Fix: run `npm run seed` in backend/ against the SAME database as DATABASE_URL.');
    } else {
      const tpl = templates[Math.floor(Math.random() * templates.length)];
      await query(
        `INSERT INTO market_event_log (event_id, start_time, end_time, active)
         VALUES ($1, now(), now() + ($2 || ' seconds')::interval, TRUE)`,
        [tpl.id, String(tpl.duration_seconds)]
      );
      await query('UPDATE market_events SET active = TRUE WHERE id = $1', [tpl.id]);
      live = await activeEvents();
    }
  }

  // Per-tick impact for each affected asset type, summed over concurrent events.
  const impactByType = {};
  for (const ev of live) {
    const ticksInEvent = Math.max(1, Math.round(ev.duration_seconds / Math.max(5, env.SIM_TICK_SECONDS)));
    const impacts = ev.price_impact || {};
    for (const [type, totalPct] of Object.entries(impacts)) {
      impactByType[type] = (impactByType[type] || 0) + (Number(totalPct) / ticksInEvent);
    }
  }

  const eventId = live.length ? live[0].event_id : null;

  await withTransaction(async client => {
    const { rows: assets } = await client.query(
      'SELECT id, type, price, base_price, expected_return, volatility FROM assets WHERE is_active FOR UPDATE'
    );

    for (const a of assets) {
      const driftPerTick = (Number(a.expected_return) / 100) / TICKS_PER_YEAR;
      const sigmaPerTick = (Number(a.volatility) / 100) / Math.sqrt(TICKS_PER_YEAR);
      const noise = gauss() * sigmaPerTick;
      const evPct = (impactByType[a.type] || 0) / 100;

      let next = Number(a.price) * (1 + driftPerTick + noise + evPct);

      // keep the simulation inside sane educational bounds
      const lo = Number(a.base_price) * 0.35;
      const hi = Number(a.base_price) * 3.0;
      next = Math.min(hi, Math.max(lo, next));
      next = rprice(next);
      if (!Number.isFinite(next) || next <= 0) next = Number(a.price);

      await client.query('UPDATE assets SET price = $2 WHERE id = $1', [a.id, next]);
      await client.query(
        'INSERT INTO asset_price_history (asset_id, price, event_id) VALUES ($1,$2,$3)',
        [a.id, next, eventId]
      );
    }

    await client.query(
      'UPDATE market_state SET tick = tick + 1, last_tick_at = now() WHERE id = 1'
    );
  });

  return { events: live.length, impactByType };
}

/* ------------------------------------------------------------------ status -- */

async function status(lang = 'en') {
  const state = await getState();
  const live = await activeEvents();
  const { rows: counts } = await query('SELECT count(*)::int AS n FROM assets WHERE is_active');
  const nextTickIn = Math.max(
    0,
    Math.round((new Date(state.last_tick_at).getTime() + TICK_MS - Date.now()) / 1000)
  );
  return {
    status: state.status,
    is_open: state.status === 'open',
    tick: state.tick,
    last_tick_at: state.last_tick_at,
    tick_seconds: env.SIM_TICK_SECONDS,
    next_tick_in: nextTickIn,
    assets_tracked: counts[0].n,
    active_event: live.length ? presentEvent(live[0], lang) : null,
    active_events: live.map(e => presentEvent(e, lang)),
    disclaimer: lang === 'ar'
      ? 'محاكاة تعليمية بأموال افتراضية — الأسعار مُولّدة وليست بيانات سوق حقيقية.'
      : 'Educational simulation using virtual money — prices are generated and are not real market data.'
  };
}

/* ------------------------------------------------------------- lifecycle --- */

function start() {
  if (timer) return;
  running = true;
  timer = setInterval(() => {
    tick({ allowGenerate: true }).catch(err =>
      // eslint-disable-next-line no-console
      console.error('[sim] tick failed:', err.message));
  }, TICK_MS);
  if (timer.unref) timer.unref();
  // eslint-disable-next-line no-console
  console.log(`[sim] market simulation running — one tick every ${env.SIM_TICK_SECONDS}s`);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  running = false;
}

module.exports = {
  start, stop, tick, status, getState, setStatus,
  activeEvents, recentEvents, eventTemplates, startEvent, expireEvents, presentEvent,
  isRunning: () => running,
  pct
};
