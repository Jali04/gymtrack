// Every table in supabase/schema.sql has RLS and is covered by the rules for connected apps (OAuth).
// Migrations that create a table after those rules must bring the rules along.
import { readFileSync, readdirSync } from 'node:fs';

const RULES = '20261231120000_connected_apps.sql';
const dir = new URL('../supabase/', import.meta.url);
const read = path => readFileSync(new URL(path, dir), 'utf8').replace(/--.*$/gm, '');
const created = sql => [...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/gi)];

const sql = read('schema.sql');
const rules = sql.match(/foreach t in array array\[([^\]]+)\] loop\s+execute format\('drop policy if exists "Connected apps: no delete"/);
const covered = new Set([...(rules?.[1] ?? '').matchAll(/'(\w+)'/g)].map(m => m[1]));
const tables = created(sql);

const errors = [];
if (!tables.length || !covered.size) errors.push('Tabellen oder Regeln für verbundene Apps nicht gefunden');
for (const m of tables) {
  const t = m[1];
  if (!new RegExp(`alter table (?:public\\.)?${t} enable row level security`, 'i').test(sql)) errors.push(`${t}: RLS fehlt`);
  if (!covered.has(t)) errors.push(`${t}: fehlt in den Regeln für verbundene Apps`);
  if (rules && m.index > rules.index) errors.push(`${t}: muss in schema.sql vor den Regeln für verbundene Apps stehen`);
}
for (const file of readdirSync(new URL('migrations/', dir)).filter(f => f > RULES)) {
  const text = read(`migrations/${file}`);
  if (created(text).length && !text.includes('Connected apps: no delete')) errors.push(`${file}: neue Tabelle ohne Regeln für verbundene Apps`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`RLS und Regeln für verbundene Apps: ${tables.length} Tabellen OK`);
