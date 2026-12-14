/**
 * Minimal in-memory stand-in for the supabase-js query builder.
 * Every query is recorded; a responder function decides what each returns.
 */
export type Filter = [method: string, ...args: unknown[]];

export interface Query {
  table: string;
  op: "select" | "insert" | "update" | "upsert" | "delete";
  payload?: unknown;
  filters: Filter[];
  terminal?: "single" | "maybeSingle" | "many";
}

export type Responder = (q: Query) => { data?: unknown; error?: unknown; count?: number } | undefined | void;

const FILTER_METHODS = [
  "eq", "neq", "not", "in", "like", "ilike", "lt", "lte", "gt", "gte", "is", "or", "match", "contains",
  "order", "limit", "range",
];

export function createFakeSupabase(responder: Responder) {
  const queries: Query[] = [];

  function from(table: string) {
    const q: Query = { table, op: "select", filters: [] };
    let opSet = false;
    queries.push(q);

    const resolve = (terminal: Query["terminal"]) => {
      q.terminal = terminal;
      const r = responder(q) || {};
      return { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null };
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const builder: any = {};
    for (const op of ["select", "insert", "update", "upsert", "delete"] as const) {
      builder[op] = (payload?: unknown) => {
        if (op !== "select" || !opSet) {
          if (op !== "select") q.payload = payload;
          q.op = op;
          opSet = op !== "select";
        }
        return builder;
      };
    }
    for (const m of FILTER_METHODS) {
      builder[m] = (...args: unknown[]) => {
        q.filters.push([m, ...args]);
        return builder;
      };
    }
    builder.single = () => Promise.resolve(resolve("single"));
    builder.maybeSingle = () => Promise.resolve(resolve("maybeSingle"));
    builder.then = (onFulfilled: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(resolve("many")).then(onFulfilled, onRejected);
    return builder;
  }

  return { from, queries };
}

/** True if the query has a filter call matching the given method and leading args. */
export function hasFilter(q: Query, method: string, ...args: unknown[]): boolean {
  return q.filters.some(
    ([m, ...rest]) => m === method && args.every((a, i) => JSON.stringify(rest[i]) === JSON.stringify(a))
  );
}

/** Value of the first `eq` filter on a column, if any. */
export function eqValue(q: Query, column: string): unknown {
  const f = q.filters.find(([m, c]) => m === "eq" && c === column);
  return f ? f[2] : undefined;
}
