// Vorlagen ändern: auf dem Gerät, im Konto und mit einem zweiten Gerät dazwischen.
import { addEdit, applyEdits, sendEdit, settleEdit, type Edit } from '../src/core/edits';
import { SignedOut } from '../src/core/sync';
import { toTemplate } from '../src/core/rows';
import type { Template } from '../src/core/types';
import { fakeDb } from './fake-db';
import { library } from './fixtures';

const row = (patch = {}) => ({
  id: 't', user_id: 'anna', name: 'Push', type: 'training', exercise_ids: ['e1'], domain: 'gym', updated_at: 100, spaeter: 'x', ...patch,
});
const send = (db: ReturnType<typeof fakeDb>, edit: Edit) => sendEdit(db.client, 'anna', edit, () => true);
const setup = () => {
  const db = fakeDb({ profiles: [{ id: 'anna' }], templates: [row()] });
  const base = toTemplate(row());
  const lib = library({ templates: [base] });
  const change = (patch: Partial<Template> | null, at = 200, edits: Edit[] = []) =>
    addEdit(edits, lib, 'templates', 't', patch && { ...(edits[0]?.item as Template ?? base), ...patch }, at);
  return { db, base, lib, change, stored: () => db.tables.templates[0] };
};

describe('Auf dem Gerät', () => {
  it('zeigt Änderungen sofort und fasst sie zusammen', () => {
    const { lib, change } = setup();
    const once = change({ name: 'Drücken' });
    const twice = change({ exerciseIds: ['e1', 'e4'] }, 300, once);
    expect(twice).toHaveLength(1);
    expect(applyEdits(lib, twice).templates).toMatchObject([{ name: 'Drücken', exerciseIds: ['e1', 'e4'], updated_at: 300 }]);
    expect(twice[0].base).toMatchObject({ name: 'Push' });
    expect(applyEdits(lib, change(null)).templates).toEqual([]);
    expect(lib.templates).toHaveLength(1);
  });
  it('stempelt immer später als der alte Stand, auch bei nachgehender Uhr', () => {
    expect(setup().change({ name: 'A' }, 5)[0].at).toBe(101);
  });
});

describe('Im Konto', () => {
  it('schreibt nur, was sich geändert hat, und lässt unbekannte Spalten stehen', async () => {
    const { db, change, stored } = setup();
    await send(db, change({ name: 'Drücken' })[0]);
    expect(db.calls).toEqual([{ table: 'templates', op: 'update', values: { name: 'Drücken', updated_at: 200 } }]);
    expect(stored()).toMatchObject({ name: 'Drücken', exercise_ids: ['e1'], spaeter: 'x' });
  });
  it('legt Neues an, auch wenn die Antwort verloren ging', async () => {
    const db = fakeDb({ profiles: [{ id: 'anna' }] });
    const [edit] = addEdit([], library(), 'templates', 'n', { id: 'n', name: 'Neu', type: 'training', exerciseIds: ['e1'], targets: { e1: { sets: 3 } } }, 200);
    db.hooks.loseAnswer = true;
    await expect(send(db, edit)).rejects.toMatchObject({ message: 'offline' });
    await send(db, edit);
    expect(db.tables.templates).toMatchObject([{ id: 'n', user_id: 'anna', name: 'Neu', targets: { e1: { sets: 3 } }, updated_at: 200 }]);
    expect(db.calls).toHaveLength(1);
  });
  it('vereint Änderungen von zwei Geräten', async () => {
    const { db, change, stored } = setup();
    const edit = change({ name: 'Drücken' })[0];
    Object.assign(stored(), { exercise_ids: ['e1', 'e7'], updated_at: 500 });
    await send(db, edit);
    expect(stored()).toMatchObject({ name: 'Drücken', exercise_ids: ['e1', 'e7'], updated_at: 501 });
  });
  it('dasselbe Feld auf beiden Geräten: die spätere Änderung gilt', async () => {
    for (const [theirs, name] of [[150, 'Hier'], [500, 'Dort']] as const) {
      const { db, change, stored } = setup();
      Object.assign(stored(), { name: 'Dort', updated_at: theirs });
      await send(db, change({ name: 'Hier' })[0]);
      expect(stored().name).toBe(name);
    }
  });
  it('ändert jemand genau dazwischen, wird neu gelesen statt überschrieben', async () => {
    const { db, change, stored } = setup();
    let once = true;
    db.hooks.before = () => {
      if (once) Object.assign(stored(), { exercise_ids: ['e2'], updated_at: 180 });
      once = false;
    };
    await send(db, change({ name: 'Drücken' })[0]);
    expect(stored()).toMatchObject({ name: 'Drücken', exercise_ids: ['e2'] });
  });
  it('fasst Zeilen anderer Konten nicht an', async () => {
    const { db, change } = setup();
    db.tables.templates.push(row({ user_id: 'ben', name: 'Bens' }));
    await send(db, change({ name: 'A' })[0]);
    await send(db, change(null, 300)[0]).catch(() => {});
    expect(db.tables.templates.find((r) => r.user_id === 'ben')).toMatchObject({ name: 'Bens', updated_at: 100 });
  });
});

describe('Löschen', () => {
  it('löscht auch, wenn die Kontokopie noch keinen Stempel hat', async () => {
    const { db, base, stored } = setup();
    const old = (name: string) => library({ templates: [{ ...base, name, updated_at: undefined }] });
    await send(db, addEdit([], old('Veraltet'), 'templates', 't', null, 300)[0]);
    expect(stored().name).toBe('Push');
    await send(db, addEdit([], old('Push'), 'templates', 't', null, 300)[0]);
    expect(db.tables.templates).toEqual([]);
  });
  it('löscht, aber nicht, was woanders danach geändert wurde', async () => {
    const a = setup();
    expect(await send(a.db, a.change(null)[0])).toBeNull();
    expect(a.db.tables.templates).toEqual([]);
    const b = setup();
    Object.assign(b.stored(), { name: 'Neuer', updated_at: 150 });
    expect(await send(b.db, b.change(null)[0])).toMatchObject({ name: 'Neuer' });
    expect(b.db.tables.templates).toHaveLength(1);
  });
  it('woanders gelöscht: hier Unverändertes kommt nicht zurück, hier danach Geändertes schon', async () => {
    const { db, change } = setup();
    const edit = change({ name: 'Danach geändert' })[0];
    db.hooks.now = edit.at + 50;
    await send(db, change(null)[0]);
    expect(await send(db, edit)).toBeNull(); // erst geändert, dann woanders gelöscht
    db.tables.deleted_records[0].deleted_at = new Date(edit.at - 50).toISOString();
    expect(await send(db, { ...edit, at: 100 })).toBeNull();
    expect(db.tables.templates).toEqual([]);
    await send(db, edit);
    expect(db.tables.templates).toMatchObject([{ name: 'Danach geändert' }]);
  });
});

it('eine Änderung während des Hochladens geht nicht verloren', async () => {
  const { db, change, stored } = setup();
  const first = change({ name: 'A' });
  const saved = await send(db, first[0]);
  const rest = settleEdit(change({ name: 'B' }, 300, first), first[0], saved);
  expect(rest).toMatchObject([{ base: { name: 'A', updated_at: 200 }, item: { name: 'B' } }]);
  await send(db, rest[0]);
  expect(stored()).toMatchObject({ name: 'B' });
  expect(settleEdit(rest, rest[0], null)).toEqual([]);
});

it('was beim Hochladen von anderen dazukam, bleibt bei einer Änderung währenddessen erhalten', async () => {
  const { db, change, stored } = setup();
  const first = change({ name: 'A' });
  Object.assign(stored(), { exercise_ids: ['e1', 'e7'], updated_at: 150 });
  const saved = await send(db, first[0]);
  const rest = settleEdit(change({ name: 'B' }, 300, first), first[0], saved);
  await send(db, rest[0]);
  expect(stored()).toMatchObject({ name: 'B', exercise_ids: ['e1', 'e7'] });
});

describe('Die Antwort fehlte', () => {
  /** `arrived`: Das Schreiben kam an, nur die Antwort nicht. */
  const lose = async (db: ReturnType<typeof fakeDb>, edit: Edit, arrived = true): Promise<Edit> => {
    let sent = edit.sent;
    db.hooks.loseAnswer = arrived;
    db.hooks.offline = !arrived;
    await expect(sendEdit(db.client, 'anna', edit, () => true, (x) => (sent = x))).rejects.toBeTruthy();
    db.hooks.offline = false;
    return { ...edit, sent };
  };
  it('danach zurückgeändert: der alte Name kommt wieder', async () => {
    const { db, change, stored } = setup();
    const edit = await lose(db, change({ name: 'A' })[0]);
    expect(stored().name).toBe('A');
    await send(db, change({ name: 'Push' }, 300, [edit])[0]);
    expect(stored().name).toBe('Push');
  });
  it('beim Anlegen: spätere Änderungen im Web bleiben', async () => {
    const db = fakeDb({ profiles: [{ id: 'anna' }] });
    const [edit] = addEdit([], library(), 'templates', 'n', { id: 'n', name: 'Neu', type: 'training', exerciseIds: ['e1'] }, 200);
    const again = await lose(db, edit);
    Object.assign(db.tables.templates[0], { name: 'Web', updated_at: 500 });
    await send(db, again);
    expect(db.tables.templates).toMatchObject([{ name: 'Web', updated_at: 500 }]);
  });
  it('nach dem Vereinen: die fremde Übung bleibt', async () => {
    const { db, change, stored } = setup();
    Object.assign(stored(), { exercise_ids: ['e1', 'e7'], updated_at: 150 });
    const edit = await lose(db, change({ name: 'A' })[0]);
    await send(db, edit);
    expect(stored()).toMatchObject({ name: 'A', exercise_ids: ['e1', 'e7'] });
  });
  it('beim Anlegen, und die Änderung danach kam gar nicht an', async () => {
    const db = fakeDb({ profiles: [{ id: 'anna' }] });
    const neu = { id: 'n', name: 'Neu', type: 'training', exerciseIds: ['e1'] };
    const edit = await lose(db, addEdit([], library(), 'templates', 'n', neu, 200)[0]);
    const second = await lose(db, addEdit([edit], library(), 'templates', 'n', { ...neu, name: 'Neu 2' }, 300)[0], false);
    await send(db, second);
    expect(db.tables.templates).toMatchObject([{ name: 'Neu 2' }]);
  });
  it('danach zurückgeändert, auch mit Fehlversuch oder fremder Änderung dazwischen', async () => {
    const { db, change, stored } = setup();
    const edit = await lose(db, change({ name: 'A' })[0]);
    const back = await lose(db, change({ name: 'Push' }, 300, [edit])[0], false);
    Object.assign(stored(), { exercise_ids: ['e1', 'e7'], updated_at: 250 });
    await send(db, back);
    expect(stored()).toMatchObject({ name: 'Push', exercise_ids: ['e1', 'e7'] });
  });
  it('Zielwerte zurückgestellt, während woanders andere dazukamen', async () => {
    const db = fakeDb({ profiles: [{ id: 'anna' }], templates: [row({ targets: { e1: { sets: 3 } } })] });
    const base = toTemplate(row({ targets: { e1: { sets: 3 } } }));
    const lib = library({ templates: [base] });
    db.tables.templates[0] = row({ targets: { e1: { sets: 3 }, e7: { sets: 4 } }, updated_at: 150 });
    const edit = await lose(db, addEdit([], lib, 'templates', 't', { ...base, targets: { e1: { sets: 5 } } }, 200)[0]);
    await send(db, addEdit([edit], lib, 'templates', 't', base, 300)[0]);
    expect(db.tables.templates[0].targets).toEqual({ e1: { sets: 3 }, e7: { sets: 4 } });
  });
  it('zweimal: eine spätere Änderung im Web bleibt', async () => {
    const { db, change, stored } = setup();
    const first = await lose(db, change({ name: 'A' })[0]);
    const second = await lose(db, change({ name: 'B' }, 300, [first])[0]);
    Object.assign(stored(), { name: 'A', updated_at: 500 });
    await send(db, second);
    expect(stored().name).toBe('A');
  });
  it('zweimal beim Anlegen: ein neuer Name aus dem Web bleibt, wenn hier nur eine Übung dazukommt', async () => {
    const db = fakeDb({ profiles: [{ id: 'anna' }] });
    const neu = { id: 'n', name: 'Neu', type: 'training', exerciseIds: ['e1'] };
    const add = (edits: Edit[], patch: object, at: number) => addEdit(edits, library(), 'templates', 'n', { ...neu, ...patch }, at)[0];
    const first = await lose(db, add([], {}, 200));
    const second = await lose(db, add([first], { name: 'Neu 2' }, 300));
    Object.assign(db.tables.templates[0], { name: 'Web', updated_at: 350 });
    await send(db, add([second], { name: 'Neu 2', exerciseIds: ['e1', 'e4'] }, 400));
    expect(db.tables.templates).toMatchObject([{ name: 'Web', exercise_ids: ['e1', 'e4'] }]);
  });
  it('kam nie an: Löschen trifft keine ungesehene fremde Änderung', async () => {
    const { db, change, stored } = setup();
    const edit = await lose(db, change({ name: 'A' })[0], false);
    Object.assign(stored(), { name: 'Web', updated_at: 150 });
    await send(db, change(null, 300, [edit])[0]);
    expect(stored().name).toBe('Web');
  });
  it('danach gelöscht, auch wenn die Uhr im Konto vorging', async () => {
    const { db, change, stored } = setup();
    Object.assign(stored(), { exercise_ids: ['e2'], updated_at: 500 });
    const edit = await lose(db, change({ name: 'A' })[0]);
    await send(db, change(null, 300, [edit])[0]);
    expect(db.tables.templates).toEqual([]);
  });
});

it('eine abgelaufene Sitzung gilt nicht als gelöscht', async () => {
  const { change } = setup();
  await expect(send(fakeDb(), change(null)[0])).rejects.toBeInstanceOf(SignedOut);
});
