// Guards against silently dropping a table from cloud sync (regression in
// PR #72: the supplements mappings were deleted by accident and nobody noticed
// for two releases). Checks js/sync.js:
//   - every table in LOCAL_DB_KEYS has a SYNC_MAPPINGS entry, unless it is
//     listed in NOT_SYNCED below with a reason (a deliberate decision)
//   - every mapping has toDb/toLocal/getLocalId/getDbId/getTimestamp
//   - every synced table exists in supabase/schema.sql and remembers deletions
// Usage: node tools/check-sync.mjs   (exit code 1 on problems)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Tables that are intentionally local-only. Removing a table from sync means
// adding it here in the same PR, so the decision is visible in review.
const NOT_SYNCED = {
  progress_pics: 'Fortschrittsfotos bleiben nur auf dem Gerät (Entscheidung Jali, 2026-12-12)'
};

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const noop = () => {};
const ctx = vm.createContext({ window: { addEventListener: noop }, document: { addEventListener: noop, getElementById: () => null, querySelector: () => null }, setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {} }, localStorage: { getItem() { return null; }, setItem() {} } });
vm.runInContext(read('js/sync.js'), ctx, { filename: 'js/sync.js' });
const { local, mapped, fns } = vm.runInContext(`({
  local: Object.keys(LOCAL_DB_KEYS),
  mapped: Object.keys(SYNC_MAPPINGS),
  fns: Object.fromEntries(Object.entries(SYNC_MAPPINGS).map(([t, m]) => [t, ['toDb','toLocal','getLocalId','getDbId','getTimestamp'].filter(k => typeof m[k] !== 'function')]))
})`, ctx);

const schema = read('supabase/schema.sql');
const remembered = (schema.match(/foreach t in array array\[([^\]]*)\]/) || [])[1] || '';
const errors = [];
for (const t of local) {
  if (!mapped.includes(t) && !NOT_SYNCED[t]) errors.push(`${t}: in LOCAL_DB_KEYS but has no SYNC_MAPPINGS entry (add it back, or list it in NOT_SYNCED with a reason)`);
  if (mapped.includes(t) && NOT_SYNCED[t]) errors.push(`${t}: listed in NOT_SYNCED but has a mapping; remove it from NOT_SYNCED`);
}
for (const [t, missing] of Object.entries(fns)) {
  if (missing.length) errors.push(`${t}: mapping lacks ${missing.join(', ')}`);
  if (!remembered.includes(`'${t}'`)) errors.push(`${t}: synced but missing in the trigger list for deleted_records in supabase/schema.sql`);
  if (!new RegExp(`create table (if not exists )?public\\.${t}\\b`, 'i').test(schema)) errors.push(`${t}: synced but no "create table public.${t}" in supabase/schema.sql`);
}

if (errors.length) {
  console.error('Sync check failed:\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log(`Sync check ok: ${mapped.length} synced tables, local-only: ${Object.keys(NOT_SYNCED).join(', ') || 'none'}`);
