// Checks that the app version is the same everywhere (CLAUDE.md "Versionsbump")
// and that every local JS/CSS file referenced in index.html is cached by sw.js.
// Usage: node tools/check-version.mjs   (exit code 1 on mismatch)
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const errors = [];

const sw = read('sw.js');
const app = read('js/app.js');
const html = read('index.html');

const swVer = (sw.match(/CACHE_VERSION\s*=\s*'v([\d.]+)'/) || [])[1];
const appVer = (app.match(/CURRENT_VERSION\s*=\s*'([\d.]+)'/) || [])[1];
if (!swVer) errors.push('CACHE_VERSION not found in sw.js');
if (!appVer) errors.push('CURRENT_VERSION not found in js/app.js');
if (swVer && appVer && swVer !== appVer) errors.push(`sw.js has v${swVer}, js/app.js has ${appVer}`);

const qs = [...html.matchAll(/\?v=([\d.]+)/g)].map(m => m[1]);
const wrong = [...new Set(qs.filter(v => v !== appVer))];
if (wrong.length) errors.push(`index.html has ?v= values ${wrong.join(', ')} (expected ${appVer})`);

// Local assets referenced from index.html must exist and be in ASSETS_TO_CACHE.
const refs = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)(?:\?[^"]*)?"/g)].map(m => m[1]);
for (const r of new Set(refs)) {
  if (!existsSync(new URL('../' + r, import.meta.url))) errors.push(`${r} is referenced in index.html but missing`);
  if (!sw.includes(`'./${r}'`)) errors.push(`${r} is not in ASSETS_TO_CACHE (sw.js)`);
}

// The legal pages open inside the app and must work offline too.
for (const f of readdirSync(new URL('../legal/', import.meta.url))) {
  if (!sw.includes(`'./legal/${f}'`)) errors.push(`legal/${f} is not in ASSETS_TO_CACHE (sw.js)`);
}

if (errors.length) {
  console.error('Version check failed:\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log(`Version check ok: ${appVer} (${qs.length} ?v= tags, ${new Set(refs).size} local assets)`);
