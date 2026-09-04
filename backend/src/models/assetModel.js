'use strict';
const { query } = require('../config/database');

const COLS = `id, symbol, name_en, name_ar, type, price, base_price, risk_level,
              expected_return, volatility, description_en, description_ar, icon, is_active, updated_at`;

async function list({ type } = {}) {
  if (type) {
    const { rows } = await query(
      `SELECT ${COLS} FROM assets WHERE is_active AND type = $1 ORDER BY id`, [type]);
    return rows;
  }
  const { rows } = await query(`SELECT ${COLS} FROM assets WHERE is_active ORDER BY id`);
  return rows;
}

async function findById(id) {
  const { rows } = await query(`SELECT ${COLS} FROM assets WHERE id = $1 AND is_active`, [id]);
  return rows[0] || null;
}

async function history(assetId, limit = 60) {
  const { rows } = await query(
    `SELECT price, recorded_at, event_id
       FROM asset_price_history
      WHERE asset_id = $1
      ORDER BY recorded_at DESC
      LIMIT $2`,
    [assetId, Math.min(Number(limit) || 60, 500)]
  );
  return rows.reverse();
}

/** Serialise an asset row for the API, choosing the caller's language. */
function present(a, lang = 'en') {
  return {
    id: a.id,
    symbol: a.symbol,
    name: lang === 'ar' ? a.name_ar : a.name_en,
    name_en: a.name_en,
    name_ar: a.name_ar,
    type: a.type,
    price: Number(a.price),
    base_price: Number(a.base_price),
    change_pct: a.base_price ? Math.round(((a.price / a.base_price) - 1) * 10000) / 100 : 0,
    risk_level: a.risk_level,
    expected_return: Number(a.expected_return),
    volatility: Number(a.volatility),
    description: lang === 'ar' ? a.description_ar : a.description_en,
    description_en: a.description_en,
    description_ar: a.description_ar,
    icon: a.icon,
    is_active: a.is_active
  };
}

module.exports = { list, findById, history, present };
