'use strict';
const { Pool } = require('pg');
const env = require('./env');

// Return NUMERIC as JS numbers (safe here: all money values are small and bounded).
const types = require('pg').types;
types.setTypeParser(1700, v => (v === null ? null : parseFloat(v)));  // numeric
types.setTypeParser(20, v => (v === null ? null : parseInt(v, 10)));  // int8

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: env.DATABASE_SSL ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 8000
});

pool.on('error', err => {
  // eslint-disable-next-line no-console
  console.error('[db] unexpected idle client error:', err.message);
});

/** Run a parameterised query. Never interpolate user input into SQL. */
function query(text, params) {
  return pool.query(text, params);
}

/**
 * Run `fn` inside a single transaction. Commits on success, ROLLBACKs on any
 * throw. Used for the atomic BUY / SELL operations.
 */
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* connection already gone */ }
    throw err;
  } finally {
    client.release();
  }
}

async function healthcheck() {
  const { rows } = await pool.query('SELECT 1 AS ok');
  return rows[0].ok === 1;
}

module.exports = { pool, query, withTransaction, healthcheck };
