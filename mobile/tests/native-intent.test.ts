import { redirectSystemPath } from '../src/app/+native-intent';

it('Links von außen öffnen keine Bildschirme', () => {
  for (const path of ['/note?index=0', 'dscpln-dev://consent', '/history/x', '/sport/x', '/sport/unit?id=x', '/run/log', 'dscpln-dev://music', '//evil', '']) {
    expect(redirectSystemPath({ path, initial: true })).toBe('/');
    expect(redirectSystemPath({ path, initial: false })).toBeNull();
  }
});
