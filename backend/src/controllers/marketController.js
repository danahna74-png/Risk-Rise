'use strict';
const marketSim = require('../services/marketSimulationService');
const portfolioService = require('../services/portfolioService');
const gamification = require('../services/gamificationService');
const v = require('../utils/validate');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const status = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json(await marketSim.status(lang));
});

const events = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const [live, recent, templates] = await Promise.all([
    marketSim.activeEvents(),
    marketSim.recentEvents(req.query.limit || 12),
    marketSim.eventTemplates()
  ]);
  res.json({
    active: live.map(e => marketSim.presentEvent(e, lang)),
    recent: recent.map(e => marketSim.presentEvent(e, lang)),
    catalogue: templates.map(e => marketSim.presentEvent(e, lang))
  });
});

/**
 * Start a market event now (educational trigger). The backend applies the
 * event's configured impact to the affected asset types.
 */
const trigger = asyncH(async (req, res) => {
  const lang = v.lang(req.body.lang || req.query.lang, 'en');
  const code = req.body.code ? v.str(req.body.code, 'code', { max: 48 }) : null;
  const before = await portfolioService.getPortfolio(req.user.id, lang).catch(() => null);
  const event = await marketSim.startEvent(code);
  const after = await portfolioService.getPortfolio(req.user.id, lang).catch(() => null);

  if (after && after.total_profit_loss >= 0 && after.holdings.length) {
    await gamification.evaluateAchievements(req.user.id, { survivedEvent: true }).catch(() => {});
  }

  res.status(201).json({
    event: marketSim.presentEvent(event, lang),
    portfolio_before: before ? { net_worth: before.net_worth, holdings_value: before.holdings_value } : null,
    portfolio_after: after ? { net_worth: after.net_worth, holdings_value: after.holdings_value } : null,
    market: await marketSim.status(lang)
  });
});

/** Advance the simulation by one tick (used by tests and the demo controls). */
const tick = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  await marketSim.tick();
  res.json(await marketSim.status(lang));
});

module.exports = { status, events, trigger, tick };
