// Was Claude als Sportart vorschlägt, muss die App genau so anzeigen können.
import { BLOCKS, fieldsOf, MAX_BLOCKS, MAX_FIELD_NAME, MAX_NAME, MAX_OPTIONS } from '../src/core/sports';
import { SPORT_ICONS } from '../src/features/sports';
import * as mcp from '../../supabase/functions/mcp/sports';

it('gleiche Bausteine, Symbole und Grenzen', () => {
  expect(mcp.SPORT_BLOCKS).toEqual(BLOCKS);
  expect([...mcp.SPORT_ICONS].sort()).toEqual(Object.keys(SPORT_ICONS).sort());
  expect([mcp.MAX_SPORT_BLOCKS, mcp.MAX_SPORT_NAME, mcp.MAX_FIELD_NAME, mcp.MAX_FOCUS]).toEqual([MAX_BLOCKS, MAX_NAME, MAX_FIELD_NAME, MAX_OPTIONS]);
});

it('die App liest jeden Vorschlag unverändert', () => {
  for (const input of [
    [{ kind: 'focus', options: ['Technik, Kraft', 'Sparring', 'sparring'] }, { kind: 'counter', name: ' Routen\nam Fels ' }, { kind: 'grade' }],
    [{ kind: 'distance' }, { kind: 'rounds' }],
    [{ kind: 'distance', unit: 'm' }],
    [{ kind: 'counter', name: '🧗'.repeat(MAX_FIELD_NAME) }],
  ]) {
    const fields = mcp.parseSportFields(input);
    expect(fieldsOf(fields)).toEqual(fields);
  }
});
