'use strict';
/** Writes database/schema.sql from the applied migrations (documentation aid). */
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', '..', 'migrations');
const out = path.join(__dirname, '..', '..', '..', 'database', 'schema.sql');
const header = `-- ============================================================================
--  Risk & Rise — complete database schema
--  Generated from backend/migrations/*.sql. Apply with:
--     createdb riskandrise
--     psql -d riskandrise -f database/schema.sql
--     (then: cd backend && npm run seed)
-- ============================================================================

`;
const body = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
  .map(f => `-- ---------- ${f} ----------\n` + fs.readFileSync(path.join(dir, f), 'utf8'))
  .join('\n\n');
fs.writeFileSync(out, header + body);
console.log('[dbdump] wrote', out);
