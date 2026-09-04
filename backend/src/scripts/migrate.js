'use strict';
/**
 * Migration runner.
 *   node src/scripts/migrate.js            → apply pending migrations
 *   node src/scripts/migrate.js --fresh    → drop the public schema first
 */
const fs = require('fs');
const path = require('path');
const { pool, query } = require('../config/database');

const DIR = path.join(__dirname, '..', '..', 'migrations');

async function main() {
  const fresh = process.argv.includes('--fresh');
  if (fresh) {
    console.log('[migrate] dropping public schema…');
    await query('DROP SCHEMA public CASCADE');
    await query('CREATE SCHEMA public');
  }

  await query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

  const { rows } = await query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map(r => r.name));

  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
  let ran = 0;
  for (const file of files) {
    if (applied.has(file)) { console.log(`[migrate] skip   ${file}`); continue; }
    const sql = fs.readFileSync(path.join(DIR, file), 'utf8');
    console.log(`[migrate] apply  ${file}`);
    await query(sql);
    await query('INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
    ran++;
  }
  console.log(`[migrate] done — ${ran} migration(s) applied, ${files.length} total.`);
}

main()
  .then(() => pool.end())
  .catch(err => { console.error('[migrate] FAILED:', err.message); pool.end(); process.exit(1); });
