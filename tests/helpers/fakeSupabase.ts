/* eslint-disable @typescript-eslint/no-explicit-any */
export interface FakeCall {
  table: string;
  op: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  columns?: string;
  values?: any;
  opts?: any;
  filters: [string, ...unknown[]][];
  single: boolean;
}

/**
 * Chainable Supabase stub. Every awaited query is recorded and answered by
 * `resolve(call)`, which returns { data, error }.
 */
export function fakeSupabase(resolve: (call: FakeCall) => { data?: any; error?: any } = () => ({ data: null })) {
  const calls: FakeCall[] = [];
  const from = (table: string) => {
    const call: FakeCall = { table, op: 'select', filters: [], single: false };
    const b: any = {};
    for (const m of ['eq', 'neq', 'in', 'not', 'order', 'limit', 'gte', 'lte', 'is', 'or']) {
      b[m] = (...a: unknown[]) => {
        call.filters.push([m, ...a]);
        return b;
      };
    }
    b.select = (cols?: string) => {
      if (call.op === 'select') call.columns = cols;
      return b;
    };
    for (const op of ['insert', 'update', 'upsert', 'delete'] as const) {
      b[op] = (values?: unknown, opts?: unknown) => {
        call.op = op;
        call.values = values;
        call.opts = opts;
        return b;
      };
    }
    const run = (single: boolean) => {
      call.single = single;
      calls.push(call);
      return Promise.resolve({ data: null, error: null, ...resolve(call) });
    };
    b.maybeSingle = () => run(true);
    b.single = () => run(true);
    b.then = (res: any, rej: any) => run(false).then(res, rej);
    return b;
  };
  return { supabase: { from } as any, calls };
}
