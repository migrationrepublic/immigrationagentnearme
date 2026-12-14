import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * createCheckoutSession, success-page fallback and the Stripe webhook route.
 * Stripe, the booking service and email are mocked — nothing real is charged.
 */

const m = vi.hoisted(() => ({
  env: { STRIPE_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", APP_URL: "https://app.example" } as Record<string, string | undefined>,
  booking: {
    getPlanById: vi.fn(),
    getAvailableSlots: vi.fn(),
    createBooking: vi.fn(),
    reserveSlotForCheckout: vi.fn(),
    finalizePaidBooking: vi.fn(),
    cancelReservation: vi.fn(),
    getPlans: vi.fn(),
    getPlanBySlug: vi.fn(),
  },
  stripe: {
    checkout: { sessions: { create: vi.fn(), expire: vi.fn(), retrieve: vi.fn() } },
    webhooks: { constructEvent: vi.fn() },
  },
  events: new Set<string>(),
}));

vi.mock("@/config/env", () => ({ env: m.env }));
vi.mock("@/lib/stripe", () => ({ stripe: m.stripe }));
vi.mock("@/modules/crm/services/booking.service", () => ({ BookingService: m.booking }));
vi.mock("@/modules/notifications/email.service", () => ({
  EmailService: { sendBookingConfirmation: vi.fn(), sendAdminBookingAlert: vi.fn() },
}));
vi.mock("@/modules/crm/services/invoice.service", () => ({ InvoiceService: { markInvoicePaidAndSend: vi.fn() } }));
vi.mock("next/headers", () => ({ headers: async () => new Map([["host", "app.example"]]) }));
vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeSupabase } = await import("../helpers/fake-supabase");
  const fake = createFakeSupabase((q) => {
    if (q.table !== "stripe_events") return;
    const id = q.filters.find(([f, c]) => f === "eq" && c === "id")?.[2] as string;
    if (q.op === "select") return { data: m.events.has(id) ? { id } : null };
    if (q.op === "insert") {
      m.events.add((q.payload as Array<{ id: string }>)[0].id);
      return { data: null };
    }
  });
  return { supabaseServer: { from: fake.from } };
});

import { createCheckoutSession, handleSuccessfulPaymentAction, getCheckoutSession } from "@/modules/crm/actions/booking";
import { POST as stripeWebhook } from "@/app/api/stripe/webhook/route";

const PLAN = { id: "11111111-1111-4111-8111-111111111111", name: "Phone Consultation", price_aud: 11500, duration_minutes: 30, is_active: true };
const FUTURE = "2099-01-15";
const input = { planId: PLAN.id, date: FUTURE, time: "10:00:00", name: "Jane Client", email: "jane@example.com", phone: "0400000000" };

beforeEach(() => {
  vi.clearAllMocks();
  m.env.STRIPE_KEY = "sk_test_x";
  m.events.clear();
  m.booking.getPlanById.mockResolvedValue(PLAN);
  m.booking.getAvailableSlots.mockResolvedValue(["09:00:00", "10:00:00"]);
  m.booking.reserveSlotForCheckout.mockResolvedValue({ id: "b1" });
  m.booking.createBooking.mockResolvedValue({ id: "free-1" });
  m.stripe.checkout.sessions.create.mockResolvedValue({ id: "cs_test_123", url: "https://checkout.stripe.com/c/pay/cs_test_123" });
  m.stripe.checkout.sessions.expire.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());

describe("createCheckoutSession — payment cannot be skipped", () => {
  it("refuses to book without payment when the Stripe key is missing in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    m.env.STRIPE_KEY = "";
    const res = await createCheckoutSession(input);
    expect(res).toEqual({ error: expect.stringMatching(/temporarily unavailable/) });
    expect(m.booking.createBooking).not.toHaveBeenCalled();
    expect(m.stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("refuses when the Stripe key is malformed in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    m.env.STRIPE_KEY = "pk_live_wrong_key_type";
    const res = await createCheckoutSession(input);
    expect(res).toHaveProperty("error");
    expect(m.booking.createBooking).not.toHaveBeenCalled();
  });

  it("only allows the no-Stripe bypass in local development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    m.env.STRIPE_KEY = "";
    const res = await createCheckoutSession(input);
    expect(res).toHaveProperty("url");
    expect(m.booking.createBooking).toHaveBeenCalledTimes(1);
  });

  it("still books genuinely free plans without Stripe", async () => {
    vi.stubEnv("NODE_ENV", "production");
    m.booking.getPlanById.mockResolvedValue({ ...PLAN, price_aud: 0 });
    const res = await createCheckoutSession(input);
    expect(res).toHaveProperty("url");
    expect(m.booking.createBooking).toHaveBeenCalledTimes(1);
    expect(m.stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });
});

describe("createCheckoutSession — slot validation before payment", () => {
  it.each([
    ["a past date", { date: "2020-01-01" }, /future/],
    ["a malformed date", { date: "next tuesday" }, /valid date/],
    ["a malformed time", { time: "10am" }, /valid time/],
    ["a slot that isn't open", { time: "13:00:00" }, /no longer available/],
  ])("rejects %s without contacting Stripe", async (_label, override, message) => {
    const res = await createCheckoutSession({ ...input, ...override });
    expect(res).toEqual({ error: expect.stringMatching(message) });
    expect(m.stripe.checkout.sessions.create).not.toHaveBeenCalled();
    expect(m.booking.reserveSlotForCheckout).not.toHaveBeenCalled();
  });

  it("rejects inactive plans", async () => {
    m.booking.getPlanById.mockResolvedValue({ ...PLAN, is_active: false });
    const res = await createCheckoutSession(input);
    expect(res).toHaveProperty("error");
    expect(m.stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("accepts HH:mm times by normalising them", async () => {
    const res = await createCheckoutSession({ ...input, time: "10:00" });
    expect(res).toHaveProperty("url");
    expect(m.booking.reserveSlotForCheckout).toHaveBeenCalledWith(expect.objectContaining({ time: "10:00:00" }));
  });
});

describe("createCheckoutSession — reservation", () => {
  it("creates a 30-minute session and reserves the slot under its id", async () => {
    const before = Math.floor(Date.now() / 1000);
    const res = await createCheckoutSession(input);
    expect(res).toEqual({ url: "https://checkout.stripe.com/c/pay/cs_test_123" });
    const args = m.stripe.checkout.sessions.create.mock.calls[0][0];
    expect(args.expires_at).toBeGreaterThanOrEqual(before + 30 * 60);
    expect(args.expires_at).toBeLessThanOrEqual(before + 30 * 60 + 5);
    expect(args.line_items[0].price_data.unit_amount).toBe(11500); // price comes from the DB plan
    expect(m.booking.reserveSlotForCheckout).toHaveBeenCalledWith(expect.objectContaining({ stripe_session_id: "cs_test_123", date: FUTURE }));
  });

  it("kills the Stripe session if someone else reserved the slot first", async () => {
    const { UserFacingError } = await import("@/lib/errors");
    m.booking.reserveSlotForCheckout.mockRejectedValue(new UserFacingError("Sorry, this time slot is no longer available. Please choose another time."));
    const res = await createCheckoutSession(input);
    expect(res).toEqual({ error: expect.stringMatching(/no longer available/) });
    expect(res).not.toHaveProperty("url");
    expect(m.stripe.checkout.sessions.expire).toHaveBeenCalledWith("cs_test_123");
  });

  it("never returns raw technical errors", async () => {
    m.stripe.checkout.sessions.create.mockRejectedValue(new Error("StripeConnectionError: ECONNRESET at 10.0.0.1"));
    const res = (await createCheckoutSession(input)) as { error: string };
    expect(res.error).not.toMatch(/ECONNRESET|10\.0\.0\.1|Stripe/);
  });
});

describe("success page fallback", () => {
  it("ignores ids that aren't Stripe checkout sessions", async () => {
    const res = await handleSuccessfulPaymentAction("mock_session_abc");
    expect(res.success).toBe(false);
    expect(m.stripe.checkout.sessions.retrieve).not.toHaveBeenCalled();
  });

  it("re-fetches the session from Stripe and finalises without creating bookings", async () => {
    const session = { id: "cs_test_123" };
    m.stripe.checkout.sessions.retrieve.mockResolvedValue(session);
    m.booking.finalizePaidBooking.mockResolvedValue("already_processed");
    await expect(handleSuccessfulPaymentAction("cs_test_123")).resolves.toEqual({ success: true });
    expect(m.booking.finalizePaidBooking).toHaveBeenCalledWith(session, { allowCreate: false });
  });

  it("returns only the display summary, not the customer's contact details", async () => {
    m.stripe.checkout.sessions.retrieve.mockResolvedValue({
      id: "cs_test_123",
      payment_status: "paid",
      customer_email: "jane@example.com",
      customer_details: { phone: "0400000000" },
      metadata: { planName: "Phone", name: "Jane", date: FUTURE, time: "10:00:00", email: "jane@example.com", phone: "0400000000", notes: "private" },
    });
    const res = await getCheckoutSession("cs_test_123");
    expect(JSON.stringify(res)).not.toMatch(/jane@example.com|0400000000|private/);
    expect(res?.metadata).toEqual({ planName: "Phone", name: "Jane", date: FUTURE, time: "10:00:00" });
  });
});

describe("Stripe webhook", () => {
  const post = (event: unknown) => {
    m.stripe.webhooks.constructEvent.mockReturnValue(event);
    return stripeWebhook(new Request("https://app.example/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=sig" },
      body: "{}",
    }));
  };
  const completed = (id = "evt_1", type = "checkout.session.completed") => ({ id, type, data: { object: { id: "cs_test_123" } } });

  it("rejects requests whose signature fails verification", async () => {
    m.stripe.webhooks.constructEvent.mockImplementation(() => { throw new Error("No signatures found"); });
    const res = await stripeWebhook(new Request("https://app.example/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": "bad" }, body: "{}" }));
    expect(res.status).toBe(400);
    expect(m.booking.finalizePaidBooking).not.toHaveBeenCalled();
  });

  it("rejects requests with no signature header", async () => {
    const res = await stripeWebhook(new Request("https://app.example/api/stripe/webhook", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
    expect(m.booking.finalizePaidBooking).not.toHaveBeenCalled();
  });

  it.each([["checkout.session.completed"], ["checkout.session.async_payment_succeeded"]])(
    "%s finalises the booking (legacy creation allowed) and records the event",
    async (type) => {
      m.booking.finalizePaidBooking.mockResolvedValue("confirmed");
      const res = await post(completed("evt_ok", type));
      expect(res.status).toBe(200);
      expect(m.booking.finalizePaidBooking).toHaveBeenCalledWith({ id: "cs_test_123" }, { allowCreate: true });
      expect(m.events.has("evt_ok")).toBe(true);
    }
  );

  it("skips events it has already processed", async () => {
    m.events.add("evt_dup");
    const res = await post(completed("evt_dup"));
    expect(res.status).toBe(200);
    expect(m.booking.finalizePaidBooking).not.toHaveBeenCalled();
  });

  it("returns 409 and does not record the event when a paid slot is unavailable", async () => {
    m.booking.finalizePaidBooking.mockResolvedValue("slot_unavailable");
    const res = await post(completed("evt_conflict"));
    expect(res.status).toBe(409);
    expect(m.events.has("evt_conflict")).toBe(false);
  });

  it("returns 400 for invalid sessions", async () => {
    m.booking.finalizePaidBooking.mockResolvedValue("invalid");
    expect((await post(completed("evt_bad"))).status).toBe(400);
  });

  it.each([["checkout.session.expired"], ["checkout.session.async_payment_failed"]])(
    "%s releases the reserved slot",
    async (type) => {
      const res = await post({ id: "evt_exp", type, data: { object: { id: "cs_test_123" } } });
      expect(res.status).toBe(200);
      expect(m.booking.cancelReservation).toHaveBeenCalledWith("cs_test_123");
      expect(m.booking.finalizePaidBooking).not.toHaveBeenCalled();
    }
  );
});
