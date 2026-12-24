// Nachgebaute Datenbank: bedingtes Ändern und Löschen, Löschmarken wie die
// Trigger in supabase/migrations/20261223150000_deleted_records.sql.
type Row = Record<string, any>;

export function fakeDb(tables: Record<string, Row[]> = {}) {
  const markers = new Map<string, number>();
  const calls: { table: string; op: string; values?: any }[] = [];
  /** Läuft vor der Antwort auf einen Schreibvorgang, `fail` lässt die Antwort danach verloren gehen. */
  const hooks: { before?: (op: string, table: string) => void; loseAnswer?: boolean; offline?: boolean; reject?: any; failContains?: any; now?: number } = {};
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

  const from = (table: string) => {
    const rows = () => (tables[table] ??= []);
    const filters: [string, unknown][] = [];
    let within: [string, Row[]] | undefined;
    let op: 'select' | 'update' | 'delete' = 'select';
    let values: Row = {};
    const matching = () => rows().filter((r) => filters.every(([k, v]) => r[k] === v) &&
      (!within || within[1].every((x) => r[within![0]]?.some((y: Row) => Object.entries(x).every(([k, v]) => y[k] === v)))));
    const answer = (data: any) => {
      if (hooks.loseAnswer) {
        hooks.loseAnswer = false;
        return { data: null, error: { message: 'offline' } };
      }
      return { data: copy(data), error: null };
    };
    const run = async () => {
      if (op === 'select') return { data: copy(matching()), error: null };
      hooks.before?.(op, table);
      if (hooks.offline) return { data: null, error: { message: 'offline' } };
      calls.push({ table, op, values: copy(values) });
      if (hooks.reject) return { data: null, error: hooks.reject };
      const hit = matching();
      if (op === 'update') hit.forEach((r) => Object.assign(r, copy(values)));
      else {
        const gone = (tables.deleted_records ??= []);
        hit.forEach((r) => markers.set(`${table}:${r.id}`, Math.max(r.updated_at, markers.get(`${table}:${r.id}`) ?? 0)));
        hit.forEach((r) => gone.push({ user_id: r.user_id, table_name: table, record_id: r.id, version: markers.get(`${table}:${r.id}`), deleted_at: new Date(hooks.now ?? Date.now()).toISOString() }));
        tables[table] = rows().filter((r) => !hit.includes(r));
      }
      return answer(hit);
    };
    const query: any = {
      select: () => query,
      eq: (k: string, v: unknown) => (filters.push([k, v]), query),
      match: (all: Row) => (filters.push(...Object.entries(all)), query),
      contains: (k: string, v: string) => ((within = [k, JSON.parse(v)]), query),
      order: () => query,
      range: async (a: number, b: number) => (within && hooks.failContains ? { data: null, error: hooks.failContains } : { data: copy(matching().slice(a, b + 1)), error: null }),
      maybeSingle: async () => ({ data: copy(matching()[0] ?? null), error: null }),
      update: (v: Row) => ((op = 'update'), (values = v), query),
      delete: () => ((op = 'delete'), query),
      upsert: (added: Row[]) => {
        let returning = false;
        const insert = async () => {
          hooks.before?.('insert', table);
          if (hooks.offline) return { data: null, error: { message: 'offline' } };
          calls.push({ table, op: 'insert', values: copy(added) });
          if (hooks.reject) return { data: null, error: hooks.reject };
          const inserted: Row[] = [];
          for (const r of added) {
            const mark = `${table}:${r.id}`;
            if (rows().some((x) => x.id === r.id) || r.updated_at <= (markers.get(mark) ?? -1)) continue;
            markers.delete(mark);
            tables.deleted_records = (tables.deleted_records ?? []).filter((x) => x.table_name !== table || x.record_id !== r.id);
            rows().push(copy(r));
            inserted.push(r);
          }
          // Wie in Postgres: Übersprungenes fehlt in der Antwort.
          return answer(returning ? inserted : null);
        };
        const pending = { select: () => ((returning = true), pending), then: (ok: any, bad: any) => insert().then(ok, bad) };
        return pending;
      },
      then: (ok: any, bad: any) => run().then(ok, bad),
    };
    return query;
  };
  return { client: { from } as any, tables, calls, hooks };
}
