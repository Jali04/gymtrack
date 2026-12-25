import { clock, paceText, parseDuration, parseNum, runTimeText, toKg, weightText } from '../src/core/format';
import { remainingSec, shiftRest, startRest, typedRest } from '../src/core/rest';

it.each([['82,5', 82.5], ['82.5', 82.5], ['80', 80], ['82,', 82], ['8-10', null], ['80kg', null], ['-5', null], ['', null]])(
  'parseNum(%s)', (text, value) => expect(parseNum(text)).toBe(value));

it.each([['90', 90], ['1:30', 90], ['1:02:05', 3725], [':45', 45], ['a', null], ['', null]])(
  'parseDuration(%s)', (text, value) => expect(parseDuration(text)).toBe(value));

it('Laufzeit und Tempo', () => {
  expect(runTimeText('25')).toBe('25:00');
  expect(runTimeText('')).toBe('');
  expect(paceText(5, '25')).toBe('5:00');
  expect(paceText(10, '1:02:05')).toBe('6:13');
  expect(paceText(null, '25:00')).toBe('');
});

it('Pfund werden in kg gespeichert und ohne Rundungsfehler wieder angezeigt', () => {
  const kg = toKg('185', 'lbs');
  expect(kg).toBeCloseTo(83.91, 2);
  expect(weightText(kg, 'lbs', 'en')).toBe('185');
  expect(weightText(82.5, 'kg', 'de')).toBe('82,5');
  expect(weightText(null, 'kg', 'de')).toBe('');
});

it('Uhr', () => {
  expect([0, 45, 90, 3725].map(clock)).toEqual(['0:00', '0:45', '1:30', '1:02:05']);
});

it('Pausentimer rechnet mit dem Endzeitpunkt', () => {
  const timer = startRest(90, 1000);
  expect(remainingSec(timer, 31_000)).toBe(60);
  expect(remainingSec(timer, 999_000)).toBe(0);
  expect(remainingSec(shiftRest(timer, 15, 31_000), 31_000)).toBe(75);
  expect(remainingSec(shiftRest(timer, -15, 85_000), 85_000)).toBe(5);
});

it.each([['2', '37', 157], ['10', '00', 600], ['2', '75', 195], ['', '45', 45], ['10', '30', null], ['0', '10', null], ['', '', null]])(
  'eingetippte Pause %s:%s', (min, sec, total) => expect(typedRest(min, sec)).toBe(total),
);
