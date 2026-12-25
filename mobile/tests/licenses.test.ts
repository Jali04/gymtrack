// Die Lizenzseite und das Privacy Manifest müssen zu den eingebauten Paketen passen.
import fs from 'node:fs';
import path from 'node:path';

import licenses from '../src/core/licenses.json';

const root = path.join(__dirname, '..');
const read = (...parts: string[]) => fs.readFileSync(path.join(root, ...parts), 'utf8');

it('jede Abhängigkeit steht mit vollem Text auf der Lizenzseite', () => {
  const listed = new Map(licenses.packages.map((p) => [p.name, p]));
  const missing = Object.keys(JSON.parse(read('package.json')).dependencies).filter((name) => !listed.has(name));
  // Fehlt etwas: scripts/licenses.mjs neu laufen lassen.
  expect(missing).toEqual([]);
  expect(licenses.packages.filter((p) => !p.license || licenses.texts[p.text].length < 300)).toEqual([]);
  expect(listed.has('@musclemap/assets')).toBe(true);
});

it('das Privacy Manifest nennt alle Gründe der eingebauten Pakete', () => {
  process.env.APP_VARIANT = 'development';
  const config = require('../app.config').default;
  const ours = new Map<string, string[]>(config.ios.privacyManifests.NSPrivacyAccessedAPITypes.map((x: any) => [x.NSPrivacyAccessedAPIType, x.NSPrivacyAccessedAPITypeReasons]));
  const packages = Object.entries<any>(JSON.parse(read('package-lock.json')).packages).filter(([dir, info]) => dir && !info.dev).map(([dir]) => dir);
  const manifests = packages.flatMap((dir) => {
    const at = path.join(root, dir);
    if (!fs.existsSync(at)) return [];
    const own = dir === 'node_modules/react-native' || fs.existsSync(path.join(at, 'ios')) || fs.existsSync(path.join(at, 'apple'));
    return own ? (fs.readdirSync(at, { recursive: true }) as string[]).filter((f) => f.endsWith('PrivacyInfo.xcprivacy') && !/node_modules|[Tt]ests/.test(f)).map((f) => path.join(at, f)) : [];
  });
  expect(manifests.length).toBeGreaterThan(5);
  const missing = manifests.flatMap((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return [...text.matchAll(/<string>(NSPrivacyAccessedAPICategory\w+)<\/string>|<string>([0-9A-Z]{4}\.\d)<\/string>/g)].map((m) => m[1] ?? m[2])
      .filter((x) => !ours.has(x) && ![...ours.values()].flat().includes(x));
  });
  expect(missing).toEqual([]);
  expect(manifests.filter((file) => /NSPrivacyTracking<\/key>\s*<true/.test(fs.readFileSync(file, 'utf8')))).toEqual([]);
});
