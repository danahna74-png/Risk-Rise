'use strict';

/** Round to 2 decimals (currency). */
const money = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
/** Round to 6 decimals (asset quantities). */
const qty = v => Math.round((Number(v) + Number.EPSILON) * 1e6) / 1e6;
/** Round to 4 decimals (unit prices). */
const price = v => Math.round((Number(v) + Number.EPSILON) * 1e4) / 1e4;
/** Round to 2 decimals (percentages). */
const pct = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

module.exports = { money, qty, price, pct };
