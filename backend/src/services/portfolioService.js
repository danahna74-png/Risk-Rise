'use strict';
/**
 * portfolioService — virtual portfolio, atomic BUY/SELL, valuation.
 *
 * Every trade runs inside ONE PostgreSQL transaction with row locks:
 *   validate → lock balance + holding + asset price → insert transaction
 *   → update balance → update holding → COMMIT
 * Any failure at any step ROLLBACKs the whole thing, so a partially applied
 * order is impossible.
 *
 * All money is virtual. No real financial transaction is ever performed.
 */
const { query, withTransaction } = require('../config/database');
const ApiError = require('../utils/ApiError');
const { money, qty: rqty, price: rprice, pct } = require('../utils/money');
const assetModel = require('../models/assetModel');

/* ------------------------------------------------------------- valuation -- */

async function getHoldings(userId, lang = 'en') {
  const { rows } = await query(
    `SELECT h.id, h.asset_id, h.quantity, h.average_price, h.invested_total, h.realized_pl,
            a.symbol, a.name_en, a.name_ar, a.type, a.price, a.base_price, a.icon,
            a.risk_level, a.volatility
       FROM portfolio_holdings h
       JOIN assets a ON a.id = h.asset_id
      WHERE h.user_id = $1 AND h.quantity > 0
      ORDER BY (h.quantity * a.price) DESC`,
    [userId]
  );
  return rows.map(h => {
    const quantity = Number(h.quantity);
    const currentPrice = Number(h.price);
    const currentValue = money(quantity * currentPrice);
    const costBasis = money(quantity * Number(h.average_price));
    const profitLoss = money(currentValue - costBasis);
    return {
      id: h.id,
      asset_id: h.asset_id,
      symbol: h.symbol,
      name: lang === 'ar' ? h.name_ar : h.name_en,
      name_en: h.name_en,
      name_ar: h.name_ar,
      type: h.type,
      icon: h.icon,
      risk_level: h.risk_level,
      quantity: rqty(quantity),
      average_price: rprice(h.average_price),
      current_price: currentPrice,
      cost_basis: costBasis,
      current_value: currentValue,
      profit_loss: profitLoss,
      profit_loss_pct: costBasis > 0 ? pct((profitLoss / costBasis) * 100) : 0,
      realized_pl: money(h.realized_pl)
    };
  });
}

/** Full portfolio view: cash + holdings + totals, all valued from DB prices. */
async function getPortfolio(userId, lang = 'en') {
  const { rows: pr } = await query(
    'SELECT virtual_balance, starting_balance FROM user_profiles WHERE user_id = $1', [userId]);
  if (!pr.length) throw ApiError.notFound('Profile not found.');

  const cash = money(pr[0].virtual_balance);
  const startingBalance = money(pr[0].starting_balance);
  const holdings = await getHoldings(userId, lang);

  const holdingsValue = money(holdings.reduce((s, h) => s + h.current_value, 0));
  const investedCost = money(holdings.reduce((s, h) => s + h.cost_basis, 0));
  const unrealised = money(holdings.reduce((s, h) => s + h.profit_loss, 0));
  const netWorth = money(cash + holdingsValue);
  const totalPl = money(netWorth - startingBalance);

  // diversification: 1 - Herfindahl index, normalised
  const total = holdingsValue || 1;
  const weights = holdings.map(h => h.current_value / total);
  const hhi = weights.reduce((s, w) => s + w * w, 0);
  const n = holdings.length || 1;
  const diversification = holdings.length
    ? Math.round(Math.max(0, Math.min(1, (1 - hhi) / (1 - 1 / n || 1))) * 100)
    : 0;

  const byType = {};
  for (const h of holdings) byType[h.type] = money((byType[h.type] || 0) + h.current_value);

  return {
    cash,
    virtual_balance: cash,
    starting_balance: startingBalance,
    holdings_value: holdingsValue,
    invested_cost: investedCost,
    net_worth: netWorth,
    unrealised_pl: unrealised,
    unrealised_pl_pct: investedCost > 0 ? pct((unrealised / investedCost) * 100) : 0,
    total_profit_loss: totalPl,
    total_profit_loss_pct: startingBalance > 0 ? pct((totalPl / startingBalance) * 100) : 0,
    diversification_score: diversification,
    distinct_asset_types: Object.keys(byType).length,
    allocation: holdings.map(h => ({
      asset_id: h.asset_id, symbol: h.symbol, name: h.name, type: h.type,
      weight_pct: pct((h.current_value / (netWorth || 1)) * 100)
    })).concat(cash > 0 ? [{
      asset_id: null, symbol: 'CASH',
      name: lang === 'ar' ? 'نقد' : 'Cash', type: 'cash',
      weight_pct: pct((cash / (netWorth || 1)) * 100)
    }] : []),
    by_type: byType,
    holdings,
    currency: 'SAR (virtual)',
    disclaimer: lang === 'ar'
      ? 'محفظة محاكاة بأموال افتراضية لأغراض تعليمية فقط.'
      : 'Simulated portfolio using virtual money — for education only.'
  };
}

async function snapshot(userId) {
  const p = await getPortfolio(userId);
  await query(
    `INSERT INTO portfolio_snapshots (user_id, net_worth, cash, holdings_value, profit_loss)
     VALUES ($1,$2,$3,$4,$5)`,
    [userId, p.net_worth, p.cash, p.holdings_value, p.total_profit_loss]
  );
  return p;
}

async function performance(userId, lang = 'en') {
  const p = await getPortfolio(userId, lang);
  const { rows: snaps } = await query(
    `SELECT net_worth, cash, holdings_value, profit_loss, recorded_at
       FROM portfolio_snapshots WHERE user_id = $1
      ORDER BY recorded_at DESC LIMIT 60`, [userId]);
  const { rows: tx } = await query(
    `SELECT count(*)::int AS trades,
            count(*) FILTER (WHERE type='BUY')::int AS buys,
            count(*) FILTER (WHERE type='SELL')::int AS sells,
            COALESCE(sum(realized_pl),0)::numeric AS realized
       FROM transactions WHERE user_id = $1`, [userId]);

  return {
    net_worth: p.net_worth,
    cash: p.cash,
    holdings_value: p.holdings_value,
    starting_balance: p.starting_balance,
    total_profit_loss: p.total_profit_loss,
    total_profit_loss_pct: p.total_profit_loss_pct,
    unrealised_pl: p.unrealised_pl,
    realized_pl: money(tx[0].realized),
    diversification_score: p.diversification_score,
    trades: tx[0].trades,
    buys: tx[0].buys,
    sells: tx[0].sells,
    best: p.holdings.slice().sort((a, b) => b.profit_loss_pct - a.profit_loss_pct)[0] || null,
    worst: p.holdings.slice().sort((a, b) => a.profit_loss_pct - b.profit_loss_pct)[0] || null,
    history: snaps.reverse().map(s => ({
      net_worth: money(s.net_worth), cash: money(s.cash),
      holdings_value: money(s.holdings_value), profit_loss: money(s.profit_loss),
      recorded_at: s.recorded_at
    })),
    by_type: p.by_type
  };
}

/* ------------------------------------------------------------------ trade -- */

/**
 * Execute a BUY or SELL atomically.
 * Throws an ApiError (and rolls back) on any validation failure.
 */
async function trade(userId, { assetId, quantity, type }) {
  const side = String(type).toUpperCase();
  if (side !== 'BUY' && side !== 'SELL') {
    throw ApiError.badRequest('Order type must be BUY or SELL.', 'INVALID_TYPE');
  }
  const q = Number(quantity);
  if (!Number.isFinite(q) || q <= 0) {
    throw ApiError.badRequest('Quantity must be greater than zero.', 'INVALID_QUANTITY');
  }
  if (q > 1e9) throw ApiError.badRequest('That quantity is unrealistically large.', 'INVALID_QUANTITY');

  return withTransaction(async client => {
    // Lock the asset row so the price cannot move mid-trade.
    const { rows: assetRows } = await client.query(
      `SELECT id, symbol, name_en, name_ar, type, price, icon
         FROM assets WHERE id = $1 AND is_active FOR UPDATE`, [assetId]);
    if (!assetRows.length) throw ApiError.notFound('That asset does not exist.', 'ASSET_NOT_FOUND');
    const asset = assetRows[0];
    const unit = rprice(asset.price);

    // Lock the user's cash balance.
    const { rows: profRows } = await client.query(
      'SELECT virtual_balance FROM user_profiles WHERE user_id = $1 FOR UPDATE', [userId]);
    if (!profRows.length) throw ApiError.notFound('Profile not found.');
    let balance = money(profRows[0].virtual_balance);

    // Lock the holding (may not exist yet).
    const { rows: holdRows } = await client.query(
      'SELECT id, quantity, average_price, invested_total, realized_pl FROM portfolio_holdings WHERE user_id = $1 AND asset_id = $2 FOR UPDATE',
      [userId, assetId]);
    const holding = holdRows[0] || null;

    const gross = money(q * unit);
    if (gross <= 0) throw ApiError.badRequest('That order value is too small.', 'INVALID_QUANTITY');

    let realized = 0;
    let newQty, newAvg, newInvested;

    if (side === 'BUY') {
      if (gross > balance) {
        throw ApiError.unprocessable(
          `Not enough virtual balance. This order costs ${gross.toFixed(2)} and you have ${balance.toFixed(2)}.`,
          'INSUFFICIENT_FUNDS',
          { required: gross, available: balance }
        );
      }
      const prevQty = holding ? Number(holding.quantity) : 0;
      const prevInvested = holding ? money(holding.invested_total) : 0;
      newQty = rqty(prevQty + q);
      newInvested = money(prevInvested + gross);
      newAvg = rprice(newInvested / newQty);
      balance = money(balance - gross);
    } else {
      const prevQty = holding ? Number(holding.quantity) : 0;
      if (prevQty <= 0) {
        throw ApiError.unprocessable('You do not hold this asset.', 'NO_HOLDING');
      }
      if (q > prevQty + 1e-9) {
        throw ApiError.unprocessable(
          `You only hold ${rqty(prevQty)} units of ${asset.symbol}.`,
          'INSUFFICIENT_QUANTITY',
          { requested: q, available: rqty(prevQty) }
        );
      }
      const avg = rprice(holding.average_price);
      realized = money((unit - avg) * q);
      newQty = rqty(prevQty - q);
      newAvg = newQty > 0 ? avg : 0;
      newInvested = money(Math.max(0, money(holding.invested_total) - money(avg * q)));
      balance = money(balance + gross);
    }

    // 1) transaction record
    const { rows: txRows } = await client.query(
      `INSERT INTO transactions (user_id, asset_id, type, quantity, price, total, realized_pl, balance_after)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, type, quantity, price, total, realized_pl, balance_after, timestamp`,
      [userId, assetId, side, rqty(q), unit, gross, realized, balance]
    );

    // 2) cash balance
    await client.query('UPDATE user_profiles SET virtual_balance = $2 WHERE user_id = $1', [userId, balance]);

    // 3) holding
    if (holding) {
      await client.query(
        `UPDATE portfolio_holdings
            SET quantity = $3, average_price = $4, invested_total = $5, realized_pl = realized_pl + $6
          WHERE id = $2 AND user_id = $1`,
        [userId, holding.id, newQty, newAvg, newInvested, realized]
      );
    } else {
      await client.query(
        `INSERT INTO portfolio_holdings (user_id, asset_id, quantity, average_price, invested_total)
         VALUES ($1,$2,$3,$4,$5)`,
        [userId, assetId, newQty, newAvg, newInvested]
      );
    }

    // 4) decision counter (used by insights + leaderboard)
    await client.query('UPDATE user_profiles SET decisions = decisions + 1 WHERE user_id = $1', [userId]);

    return {
      transaction: {
        id: txRows[0].id,
        type: txRows[0].type,
        asset_id: assetId,
        symbol: asset.symbol,
        quantity: Number(txRows[0].quantity),
        price: Number(txRows[0].price),
        total: money(txRows[0].total),
        realized_pl: money(txRows[0].realized_pl),
        timestamp: txRows[0].timestamp
      },
      virtual_balance: balance,
      holding: { asset_id: assetId, quantity: newQty, average_price: newAvg }
    };
  });
}

/* ----------------------------------------------------------- transactions -- */

async function listTransactions(userId, { limit = 50, offset = 0, type, assetId } = {}) {
  const where = ['t.user_id = $1'];
  const params = [userId];
  let i = 2;
  if (type) { where.push(`t.type = $${i++}`); params.push(String(type).toUpperCase()); }
  if (assetId) { where.push(`t.asset_id = $${i++}`); params.push(assetId); }
  params.push(Math.min(Number(limit) || 50, 200), Math.max(0, Number(offset) || 0));

  const { rows } = await query(
    `SELECT t.id, t.type, t.quantity, t.price, t.total, t.realized_pl, t.balance_after, t.timestamp,
            a.id AS asset_id, a.symbol, a.name_en, a.name_ar, a.icon, a.type AS asset_type
       FROM transactions t
       JOIN assets a ON a.id = t.asset_id
      WHERE ${where.join(' AND ')}
      ORDER BY t.timestamp DESC, t.id DESC
      LIMIT $${i++} OFFSET $${i}`,
    params
  );
  const { rows: cnt } = await query(
    `SELECT count(*)::int AS n FROM transactions t WHERE ${where.join(' AND ')}`,
    params.slice(0, params.length - 2)
  );
  return {
    total: cnt[0].n,
    transactions: rows.map(t => ({
      id: t.id, type: t.type, asset_id: t.asset_id, symbol: t.symbol,
      name_en: t.name_en, name_ar: t.name_ar, icon: t.icon, asset_type: t.asset_type,
      quantity: Number(t.quantity), price: Number(t.price), total: money(t.total),
      realized_pl: money(t.realized_pl), balance_after: money(t.balance_after),
      timestamp: t.timestamp
    }))
  };
}

module.exports = { getPortfolio, getHoldings, performance, snapshot, trade, listTransactions };
