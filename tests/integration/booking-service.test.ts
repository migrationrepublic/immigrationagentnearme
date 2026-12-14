import { describe, it, expect, vi, beforeEach } from "vitest";
import type { MemoryDb } from "../helpers/memory-db";

/**
 * BookingService against an in-memory bookings table: slot reservation,
 * double-booking races, reservation expiry and idempotent payment finalisation.
 */

const state = vi.hoisted(() => ({ db: null as unknown as MemoryDb }));

vi.mock("@/lib/supabase/admin", () => ({
  supabaseServer: { from: (t: string) => state.db.from(t) },
}));

const side = vi.hoisted(() => ({
  sendBookingConfirmation: vi.fn(async () => undefined),
  sendAdminAlert: vi.fn(async () => undefined),
  createDraftInvoiceForBooking: vi.fn(async () => null),
  markInvoicePaidAndSend: vi.fn(async () => undefined),
  getOrCreateFromBooking: vi.fn(async () => null),
}));
vi.mock("@/modules/notifications/email", () => ({
  sendBookingConfirmation: side.sendBookingConfirmation,
  sendAdminAlert: side.sendAdminAlert,
}));
vi.mock("@/modules/crm/services/invoice.service", () => ({
  InvoiceService: {
    createDraftInvoiceForBooking: side.createDraftInvoiceForBooking,
    markInvoicePaidAndSend: side.markInvoicePaidAndSend,
  },
}));
vi.mock("@/modules/crm/services/customer.service", () => ({
  CustomerService: { getOrCreateFromBooking: side.getOrCreateFromBooking },
}));

import { createMemoryDb } from "../helpers/memory-db";
import { BookingService } from "@/modules/crm/services/booking.service";
import { UserFacingError } from "@/lib/errors";

const SLOT = { date: "2026-12-10", time: "10:00:00" };
const PLAN = "plan-phone";

function reservation(sessionId: string, name = "Client A") {
  return {
    name,
    email: `${name.replace(/\s/g, "").toLowerCase()}@example.com`,
    phone: "0400000000",
    plan_id: PLAN,
    ...SLOT,
    notes: "",
    stripe_session_id: sessionId,
  };
}

function paidSession(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    payment_status: "paid",
    status: "complete",
    mode: "payment",
    currency: "aud",
    amount_total: 11500,
    metadata: { name: "Client A", email: "clienta@example.com", phone: "0400000000", planId: PLAN, planName: "Phone Consultation", ...SLOT },
    ...overrides,
  } as unknown as Parameters<typeof BookingService.finalizePaidBooking>[0];
}

const active = () => state.db.tables.bookings.filter((b) => b.status !== "cancelled");

beforeEach(() => {
  vi.clearAllMocks();
  state.db = createMemoryDb();
});

describe("reserveSlotForCheckout", () => {
  it("holds the slot as a pending booking tied to the Stripe session", async () => {
    const booking = await BookingService.reserveSlotForCheckout(reservation("cs_test_A"));
    expect(booking).toMatchObject({ status: "pending", stripe_session_id: "cs_test_A", ...SLOT });
    // No customer, invoice or email until payment is confirmed
    expect(side.getOrCreateFromBooking).not.toHaveBeenCalled();
    expect(side.sendBookingConfirmation).not.toHaveBeenCalled();
  });

  it("refuses a slot already booked by any consultation type", async () => {
    state.db.seedBooking({ ...SLOT, status: "confirmed", plan_id: "plan-video" });
    await expect(BookingService.reserveSlotForCheckout(reservation("cs_test_A"))).rejects.toBeInstanceOf(UserFacingError);
    expect(active()).toHaveLength(1);
  });

  it("refuses a slot held by another customer's unexpired checkout", async () => {
    await BookingService.reserveSlotForCheckout(reservation("cs_test_A"));
    await expect(BookingService.reserveSlotForCheckout(reservation("cs_test_B", "Client B"))).rejects.toThrow(/no longer available/);
  });

  it("refuses an admin-blocked slot", async () => {
    state.db.tables.availability.push({ ...SLOT, plan_id: PLAN, is_booked: true });
    await expect(BookingService.reserveSlotForCheckout(reservation("cs_test_A"))).rejects.toThrow(/no longer available/);
  });

  it("lets exactly one of two simultaneous checkouts win the slot", async () => {
    const results = await Promise.allSettled([
      BookingService.reserveSlotForCheckout(reservation("cs_test_A", "Client A")),
      BookingService.reserveSlotForCheckout(reservation("cs_test_B", "Client B")),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(active()).toHaveLength(1);
  });

  it("five simultaneous checkouts still produce exactly one holder", async () => {
    const results = await Promise.allSettled(
      ["A", "B", "C", "D", "E"].map((n) => BookingService.reserveSlotForCheckout(reservation(`cs_test_${n}`, `Client ${n}`)))
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(active()).toHaveLength(1);
  });

  it("maps a database unique-index violation to the friendly slot message", async () => {
    state.db = createMemoryDb({ uniqueActiveSlot: true });
    // Simulate a row the pre-check can't see (inserted between check and insert)
    const spy = vi.spyOn(BookingService as unknown as { assertSlotFree: () => Promise<void> }, "assertSlotFree").mockResolvedValue();
    state.db.seedBooking({ ...SLOT, status: "confirmed" });
    await expect(BookingService.reserveSlotForCheckout(reservation("cs_test_A"))).rejects.toThrow(/no longer available/);
    spy.mockRestore();
  });
});

describe("releaseExpiredReservations", () => {
  it("only releases stale online-checkout reservations", async () => {
    const old = "2026-11-23T00:00:00.000Z"; // far older than 35 minutes
    const fresh = new Date(Date.now() + 60_000).toISOString();
    const stale = state.db.seedBooking({ ...SLOT, status: "pending", stripe_session_id: "cs_live_stale", created_at: old });
    const recent = state.db.seedBooking({ date: "2026-12-11", time: SLOT.time, status: "pending", stripe_session_id: "cs_live_new", created_at: fresh });
    const adminPending = state.db.seedBooking({ date: "2026-12-12", time: SLOT.time, status: "pending", stripe_session_id: null, created_at: old });
    const mockSession = state.db.seedBooking({ date: "2026-12-13", time: SLOT.time, status: "pending", stripe_session_id: "mock_session_x", created_at: old });

    await BookingService.releaseExpiredReservations();

    expect(stale.status).toBe("cancelled");
    expect(recent.status).toBe("pending");
    expect(adminPending.status).toBe("pending");
    expect(mockSession.status).toBe("pending");
  });

  it("an abandoned checkout no longer blocks the slot", async () => {
    state.db.seedBooking({ ...SLOT, status: "pending", stripe_session_id: "cs_live_abandoned", created_at: "2026-11-23T00:00:00.000Z" });
    await expect(BookingService.reserveSlotForCheckout(reservation("cs_test_new"))).resolves.toMatchObject({ status: "pending" });
  });
});

describe("finalizePaidBooking", () => {
  it("confirms a paid reservation once: customer, paid invoice and emails", async () => {
    await BookingService.reserveSlotForCheckout(reservation("cs_test_A"));
    await expect(BookingService.finalizePaidBooking(paidSession("cs_test_A"), { allowCreate: false })).resolves.toBe("confirmed");

    expect(state.db.tables.bookings[0].status).toBe("confirmed");
    expect(side.getOrCreateFromBooking).toHaveBeenCalledTimes(1);
    expect(side.createDraftInvoiceForBooking).toHaveBeenCalledTimes(1);
    expect(side.markInvoicePaidAndSend).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ mode: "Stripe", referenceNumber: "cs_test_A", amount: 115 }));
    expect(side.sendBookingConfirmation).toHaveBeenCalledTimes(1);
    expect(side.sendAdminAlert).toHaveBeenCalledTimes(1);
  });

  it("webhook and success page racing: one confirms, the other is a no-op (no duplicate emails)", async () => {
    await BookingService.reserveSlotForCheckout(reservation("cs_test_A"));
    const results = await Promise.all([
      BookingService.finalizePaidBooking(paidSession("cs_test_A"), { allowCreate: true }),
      BookingService.finalizePaidBooking(paidSession("cs_test_A"), { allowCreate: false }),
    ]);
    expect(results.sort()).toEqual(["already_processed", "confirmed"]);
    expect(side.sendBookingConfirmation).toHaveBeenCalledTimes(1);
    expect(side.markInvoicePaidAndSend).toHaveBeenCalledTimes(1);
  });

  it("is idempotent for repeated webhook deliveries", async () => {
    await BookingService.reserveSlotForCheckout(reservation("cs_test_A"));
    await BookingService.finalizePaidBooking(paidSession("cs_test_A"), { allowCreate: true });
    await expect(BookingService.finalizePaidBooking(paidSession("cs_test_A"), { allowCreate: true })).resolves.toBe("already_processed");
    expect(side.sendBookingConfirmation).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["unpaid", { payment_status: "unpaid" }, "not_paid"],
    ["incomplete", { status: "open" }, "not_paid"],
    ["wrong currency", { currency: "usd" }, "invalid"],
    ["subscription mode", { mode: "subscription" }, "invalid"],
    ["missing metadata", { metadata: { name: "x" } }, "invalid"],
  ])("rejects a %s session without changing anything", async (_label, overrides, expected) => {
    const res = await BookingService.reserveSlotForCheckout(reservation("cs_test_A"));
    await expect(BookingService.finalizePaidBooking(paidSession("cs_test_A", overrides), { allowCreate: true })).resolves.toBe(expected);
    expect(state.db.tables.bookings.find((b) => b.id === res.id)!.status).toBe("pending");
    expect(side.sendBookingConfirmation).not.toHaveBeenCalled();
  });

  it("re-confirms a payment that arrived after its reservation expired, if the slot is still free", async () => {
    state.db.seedBooking({ ...SLOT, status: "cancelled", stripe_session_id: "cs_test_late" });
    await expect(BookingService.finalizePaidBooking(paidSession("cs_test_late"), { allowCreate: true })).resolves.toBe("confirmed");
    expect(active()).toHaveLength(1);
  });

  it("flags a late payment whose slot was taken meanwhile (no second booking)", async () => {
    state.db.seedBooking({ ...SLOT, status: "cancelled", stripe_session_id: "cs_test_late" });
    state.db.seedBooking({ ...SLOT, status: "confirmed", stripe_session_id: "cs_test_other" });
    await expect(BookingService.finalizePaidBooking(paidSession("cs_test_late"), { allowCreate: true })).resolves.toBe("slot_unavailable");
    expect(active()).toHaveLength(1);
    expect(side.sendBookingConfirmation).not.toHaveBeenCalled();
  });

  it("success page never creates bookings without a reservation", async () => {
    await expect(BookingService.finalizePaidBooking(paidSession("cs_test_legacy"), { allowCreate: false })).resolves.toBe("not_found");
    expect(state.db.tables.bookings).toHaveLength(0);
  });

  it("webhook creates a booking for legacy sessions (started before reservations) when the slot is free", async () => {
    await expect(BookingService.finalizePaidBooking(paidSession("cs_test_legacy"), { allowCreate: true })).resolves.toBe("confirmed");
    expect(active()).toHaveLength(1);
    expect(side.sendBookingConfirmation).toHaveBeenCalledTimes(1);
  });

  it("webhook reports a legacy session whose slot is taken, without double-booking", async () => {
    state.db.seedBooking({ ...SLOT, status: "confirmed" });
    await expect(BookingService.finalizePaidBooking(paidSession("cs_test_legacy"), { allowCreate: true })).resolves.toBe("slot_unavailable");
    expect(active()).toHaveLength(1);
  });
});

describe("cancelReservation", () => {
  it("releases only a still-pending reservation", async () => {
    await BookingService.reserveSlotForCheckout(reservation("cs_test_A"));
    await BookingService.cancelReservation("cs_test_A");
    expect(state.db.tables.bookings[0].status).toBe("cancelled");
  });

  it("never cancels a confirmed booking", async () => {
    state.db.seedBooking({ ...SLOT, status: "confirmed", stripe_session_id: "cs_test_A" });
    await BookingService.cancelReservation("cs_test_A");
    expect(state.db.tables.bookings[0].status).toBe("confirmed");
  });
});
