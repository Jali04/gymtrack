// Schreibt src/core/licenses.json: alle fremden Pakete, die in der iPhone-App stecken, mit Lizenztext.
// Nach einer Änderung an den Abhängigkeiten (der Test in tests/licenses.test.ts sagt Bescheid):
//   APP_VARIANT=development npx expo export -p ios --no-bytecode --source-maps --output-dir /tmp/lic
//   node scripts/licenses.mjs /tmp/lic
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

/** Metro teilt die Karte in Abschnitte. */
const sourcesOf = (map) => map.sources ?? map.sections.flatMap((s) => s.map.sources);
const maps = fs.readdirSync(process.argv[2], { recursive: true }).filter((f) => f.endsWith('.js.map'));
if (!maps.length) throw new Error('Keine .js.map gefunden');
const dirs = new Set();
for (const file of maps) {
  for (const source of sourcesOf(JSON.parse(fs.readFileSync(path.join(process.argv[2], file), 'utf8')))) {
    const found = source.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0];
    if (found) dirs.add(found.slice(found.indexOf('node_modules/')));
  }
}
// Reine native Pakete tauchen im JavaScript nicht immer auf.
for (const name of Object.keys(JSON.parse(read('package.json')).dependencies)) dirs.add(`node_modules/${name}`);
for (const [dir, info] of Object.entries(JSON.parse(read('package-lock.json')).packages)) {
  if (!info.dev && dir && fs.existsSync(path.join(root, dir, 'expo-module.config.json'))) dirs.add(dir);
}

const meta = read('node_modules/react-native/LICENSE');
/** Pakete ohne eigene Datei: MIT verlangt trotzdem Urheber und vollen Text. */
function fallback(name, license, author) {
  if (license !== 'MIT') throw new Error(`${name}: Lizenztext fehlt (${license})`);
  if (name.startsWith('@react-native/')) return meta;
  if (!author) throw new Error(`${name}: Urheber fehlt`);
  return `MIT License\n\nCopyright (c) ${author.replace(/\s*<.*/, '')}\n\n${meta.slice(meta.indexOf('Permission is hereby'))}`;
}

const entries = new Map();
for (const dir of dirs) {
  const pkg = JSON.parse(read(dir, 'package.json'));
  const file = fs.readdirSync(path.join(root, dir)).find((f) => /^(licen[cs]e|copying)/i.test(f));
  const license = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type;
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
  entries.set(pkg.name, { name: pkg.name, license, text: file ? read(dir, file) : fallback(pkg.name, license, author) });
}
// Kommen erst mit „pod install“ dazu. mobile.yml meldet Pods, die hier fehlen.
const NATIVE = {
  Boost: 'BSL-1.0', Folly: 'Apache-2.0', Hermes: 'MIT', SocketRocket: 'BSD-3-Clause', Yoga: 'MIT',
  'double-conversion': 'BSD-3-Clause', fast_float: 'MIT', fmt: 'MIT', glog: 'BSD-3-Clause',
  // über expo-image-manipulator
  SDWebImage: 'MIT', SDWebImageWebPCoder: 'MIT', libwebp: 'BSD-3-Clause',
};
for (const [name, license] of Object.entries(NATIVE)) entries.set(name, { name, license, text: read('scripts/native-licenses', `${name}.txt`) });
// Kein npm-Paket der App: Figuren für die Muskelkarte, siehe src/ui/body-figures.ts
entries.set('@musclemap/assets', { name: '@musclemap/assets', license: 'MIT', text: read('../LICENSES/musclemap-MIT.txt') });

// Gleiche Texte nur einmal.
const texts = [];
const packages = [...entries.values()].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())).map(({ name, license, text }) => {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!texts.includes(clean)) texts.push(clean);
  return { name, license, text: texts.indexOf(clean) };
});
fs.writeFileSync(path.join(root, 'src/core/licenses.json'), `${JSON.stringify({ packages, texts }, null, 1)}\n`);
console.log(`${packages.length} Pakete, ${texts.length} Texte`);
