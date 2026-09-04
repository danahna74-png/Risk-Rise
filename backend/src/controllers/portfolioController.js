'use strict';
const portfolioService = require('../services/portfolioService');
const gamification = require('../services/gamificationService');
const userModel = require('../models/userModel');
const marketSim = require('../services/marketSimulationService');
const v = require('../utils/validate');
const ApiError = require('../utils/ApiError');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const get = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json(await portfolioService.getPortfolio(req.user.id, lang));
});

const performance = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  res.json(await portfolioService.performance(req.user.id, lang));
});

async function doTrade(req, res, side) {
  const lang = v.lang(req.body.lang || req.query.lang, 'en');
  const assetId = v.intId(req.body.asset_id, 'asset_id');
  let quantity;
  if (req.body.quantity !== undefined) {
    quantity = v.positiveNumber(req.body.quantity, 'Quantity');
  } else if (req.body.amount !== undefined && side === 'BUY') {
    // convenience: buy by cash amount
    const amount = v.positiveNumber(req.body.amount, 'Amount');
    const assetModel = require('../models/assetModel');
    const asset = await assetModel.findById(assetId);
    if (!asset) throw ApiError.notFound('That asset does not exist.', 'ASSET_NOT_FOUND');
    quantity = amount / Number(asset.price);
    if (!(quantity > 0)) throw ApiError.badRequest('That amount is too small to buy any units.', 'AMOUNT_TOO_SMALL');
  } else {
    throw ApiError.badRequest('Send a quantity (or, for BUY, an amount).', 'MISSING_QUANTITY');
  }

  const result = await portfolioService.trade(req.user.id, { assetId, quantity, type: side });

  // gamification hooks (never allowed to break the trade itself)
  let unlocked = [];
  try {
    await userModel.touchStreak(req.user.id);
    unlocked = await gamification.evaluateAchievements(req.user.id);
    if (side === 'BUY') {
      await gamification.progressReward(req.user.id, 'first_trade', 1);
      const stats = await gamification.userStats(req.user.id);
      if (stats.distinct_asset_types >= 4) await gamification.progressReward(req.user.id, 'diversify_four', 1);
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[portfolio] gamification hook failed:', err.message);
  }

  const portfolio = await portfolioService.getPortfolio(req.user.id, lang);
  await portfolioService.snapshot(req.user.id).catch(() => {});
  const profile = await userModel.getProfile(req.user.id);

  res.status(201).json({
    ok: true,
    ...result,
    portfolio,
    xp: profile.xp,
    coins: profile.coins,
    achievements_unlocked: unlocked,
    market: await marketSim.status(lang)
  });
}

const buy = asyncH((req, res) => doTrade(req, res, 'BUY'));
const sell = asyncH((req, res) => doTrade(req, res, 'SELL'));

const transactions = asyncH(async (req, res) => {
  const type = req.query.type ? v.oneOf(String(req.query.type).toUpperCase(), ['BUY', 'SELL'], 'type') : null;
  const out = await portfolioService.listTransactions(req.user.id, {
    limit: req.query.limit, offset: req.query.offset, type,
    assetId: req.query.asset_id ? v.intId(req.query.asset_id, 'asset_id') : null
  });
  res.json(out);
});

module.exports = { get, performance, buy, sell, transactions };
