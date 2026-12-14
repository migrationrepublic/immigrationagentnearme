import { createFakeSupabase, type Query } from "./fake-supabase";

/**
 * A tiny in-memory table store that actually evaluates the supabase-js
 * filters used by BookingService, so concurrency and state transitions can be
 * tested for real (interleaving happens at every `await`).
 */
type Row = Record<string, unknown>;

function likeToRegex(pattern: string): RegExp {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
  return new RegExp(`^${escaped}$`);
}

function matches(row: Row, q: Query): boolean {
  return q.filters.every(([m, col, a, b]) => {
    const v = row[col as string];
    switch (m) {
      case "eq": return v === a;
      case "neq": return v !== a;
      case "not": return a === "eq" ? v !== b : true;
      case "in": return (a as unknown[]).includes(v);
      case "like": return typeof v === "string" && likeToRegex(a as string).test(v);
      case "lt": return String(v) < String(a);
      default: return true; // order / limit handled separately
    }
  });
}

export function createMemoryDb(opts: { uniqueActiveSlot?: boolean } = {}) {
  const tables: Record<string, Row[]> = { bookings: [], availability: [], stripe_events: [] };
  let seq = 0;
  // Start at the real current time: reservation expiry compares created_at
  // against Date.now().
  let clock = Date.now();
  const nextId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
  const nextTime = () => new Date((clock += 1000)).toISOString();

  const activeSlotTaken = (row: Row, excludeId?: unknown) =>
    tables.bookings.some(
      (b) => b.id !== excludeId && b.status !== "cancelled" && b.date === row.date && b.time === row.time
    );

  const fake = createFakeSupabase((q) => {
    const rows = (tables[q.table] ??= []);
    if (q.op === "select") {
      let out = rows.filter((r) => matches(r, q));
      const orders = q.filters.filter(([m]) => m === "order");
      out = [...out].sort((x, y) => {
        for (const [, col, o] of orders) {
          const asc = (o as { ascending?: boolean })?.ascending !== false;
          const c = String(x[col as string]).localeCompare(String(y[col as string]));
          if (c !== 0) return asc ? c : -c;
        }
        return 0;
      });
      const limit = q.filters.find(([m]) => m === "limit");
      if (limit) out = out.slice(0, limit[1] as number);
      if (q.terminal === "many") return { data: out };
      if (q.terminal === "single" && out.length === 0) return { error: { code: "PGRST116", message: "no rows" } };
      return { data: out[0] ?? null };
    }
    if (q.op === "insert") {
      const inserted: Row[] = [];
      for (const raw of q.payload as Row[]) {
        const row: Row = { id: nextId(), created_at: nextTime(), ...raw };
        if (q.table === "bookings") {
          if (row.stripe_session_id && rows.some((r) => r.stripe_session_id === row.stripe_session_id)) {
            return { error: { code: "23505", message: "duplicate stripe_session_id" } };
          }
          if (opts.uniqueActiveSlot && row.status !== "cancelled" && activeSlotTaken(row)) {
            return { error: { code: "23505", message: "duplicate active slot" } };
          }
        }
        rows.push(row);
        inserted.push(row);
      }
      return { data: q.terminal === "many" ? inserted : inserted[0] };
    }
    if (q.op === "update") {
      const targets = rows.filter((r) => matches(r, q));
      const patch = q.payload as Row;
      if (
        q.table === "bookings" &&
        opts.uniqueActiveSlot &&
        patch.status &&
        patch.status !== "cancelled" &&
        targets.some((t) => activeSlotTaken(t, t.id))
      ) {
        return { error: { code: "23505", message: "duplicate active slot" } };
      }
      targets.forEach((t) => Object.assign(t, patch));
      return { data: q.terminal === "many" ? targets : targets[0] ?? null };
    }
    if (q.op === "upsert") return { data: null };
    return { data: null };
  });

  function seedBooking(row: Partial<Row>): Row {
    const full: Row = {
      id: nextId(),
      created_at: nextTime(),
      name: "Seed Client",
      email: "seed@example.com",
      phone: "0400000000",
      plan_id: "plan-phone",
      notes: "",
      stripe_session_id: null,
      ...row,
    };
    tables.bookings.push(full);
    return full;
  }

  return { from: fake.from, queries: fake.queries, tables, seedBooking };
}

export type MemoryDb = ReturnType<typeof createMemoryDb>;
