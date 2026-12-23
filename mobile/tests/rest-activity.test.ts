// Countdown auf dem Sperrbildschirm: was an iOS geht und in welcher Reihenfolge.
import { startRest } from '../src/core/rest';

const mockCalls: string[] = [];
let mockShow = async (..._args: unknown[]) => {};

jest.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    show: async (...args: unknown[]) => {
      await mockShow(...args);
      mockCalls.push(`show ${args.slice(2).join('|')}`);
    },
    end: async () => void mockCalls.push('end'),
  }),
}));
jest.mock('react-native', () => ({ AppState: { addEventListener: jest.fn(), currentState: 'active' } }));
jest.mock('../src/lib/i18n', () => ({ t: (key: string) => key }));

import { AppState } from 'react-native';

import { syncRestActivity } from '../src/lib/rest-activity';

const setAppState = (state: string) => {
  (AppState as { currentState: string }).currentState = state;
  (AppState.addEventListener as jest.Mock).mock.calls[0][1](state);
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  mockCalls.length = 0;
  mockShow = async () => {};
});
afterEach(async () => {
  setAppState('active');
  syncRestActivity(null);
  await settle();
});

test('zeigt nur neutrale Texte und die Zeiten der Pause', async () => {
  const seen = jest.fn(async (..._args: unknown[]) => {});
  mockShow = seen;
  const rest = startRest(90);
  syncRestActivity(rest);
  await settle();
  expect(seen).toHaveBeenCalledWith(rest.endAt - 90_000, rest.endAt, 'pause', 'restOver');
});

test('schnelles Überspringen lässt keine Anzeige stehen', async () => {
  mockShow = () => new Promise((resolve) => setTimeout(resolve, 5));
  syncRestActivity(startRest(90));
  syncRestActivity(null);
  await settle();
  expect(mockCalls).toEqual(['show pause|restOver', 'end']);
});

test('eine abgelaufene Pause wird entfernt statt gezeigt', async () => {
  syncRestActivity({ endAt: Date.now() - 1000, totalSec: 90 });
  await settle();
  expect(mockCalls).toEqual(['end']);
});

test('ein Fehler von iOS hält spätere Aufrufe nicht auf', async () => {
  mockShow = async () => { throw new Error('nicht erlaubt'); };
  syncRestActivity(startRest(90));
  syncRestActivity(null);
  await settle();
  expect(mockCalls).toEqual(['end']);
});

test('läuft die Pause bei offener App ab, verschwindet die Anzeige von selbst', async () => {
  syncRestActivity({ endAt: Date.now() + 30, totalSec: 90 });
  setAppState('active');
  await settle();
  expect(mockCalls).toEqual(['show pause|restOver']);
  await settle();
  expect(mockCalls).toEqual(['show pause|restOver', 'end']);
});

test('bei gesperrtem Handy bleibt sie stehen, bis die App wieder offen ist', async () => {
  syncRestActivity({ endAt: Date.now() + 5, totalSec: 90 });
  setAppState('background');
  await settle();
  expect(mockCalls).toEqual(['show pause|restOver']);
  setAppState('active');
  await settle();
  expect(mockCalls).toEqual(['show pause|restOver', 'end']);
});
