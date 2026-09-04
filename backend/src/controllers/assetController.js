'use strict';
const assetModel = require('../models/assetModel');
const v = require('../utils/validate');
const ApiError = require('../utils/ApiError');

const asyncH = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const list = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const type = req.query.type
    ? v.oneOf(req.query.type, ['stocks', 'real_estate', 'gold', 'energy', 'sukuk', 'bonds', 'funds', 'cash'], 'type')
    : null;
  const rows = await assetModel.list({ type });
  res.json({
    count: rows.length,
    assets: rows.map(a => assetModel.present(a, lang)),
    disclaimer: lang === 'ar'
      ? 'أصول محاكاة تعليمية — الأسعار مُولّدة وليست بيانات سوق حقيقية.'
      : 'Simulated educational assets — prices are generated and are not real market data.'
  });
});

const detail = asyncH(async (req, res) => {
  const lang = v.lang(req.query.lang, 'en');
  const id = v.intId(req.params.id, 'Asset id');
  const asset = await assetModel.findById(id);
  if (!asset) throw ApiError.notFound('That asset does not exist.', 'ASSET_NOT_FOUND');
  const history = await assetModel.history(id, req.query.points || 60);
  res.json({
    asset: assetModel.present(asset, lang),
    history: history.map(h => ({ price: Number(h.price), at: h.recorded_at, event_id: h.event_id }))
  });
});

module.exports = { list, detail };
