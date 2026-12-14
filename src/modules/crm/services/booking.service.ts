import { supabaseServer } from "@/lib/supabase/admin";
import { Booking, Plan } from "@/types";
import { InvoiceService } from "@/modules/crm/services/invoice.service";
import { CustomerService } from "@/modules/crm/services/customer.service";
import { UserFacingError } from "@/lib/errors";
import { sendBookingConfirmation, sendAdminAlert } from "@/modules/notifications/email";
import type Stripe from "stripe";

const SLOT_TAKEN_MESSAGE = "Sorry, this time slot is no longer available. Please choose another time.";

export type FinalizeResult =
  | "confirmed"          // this call confirmed the booking (emails sent)
  | "already_processed"  // confirmed earlier (webhook or success page): nothing to do
  | "slot_unavailable"   // paid, but the slot is taken: needs manual follow-up/refund
  | "not_paid"
  | "not_found"
  | "invalid";

/**
 * BookingService
 * 
 * Responsible for:
 * - Availability slots loading
 * - Stripe checkout integration
 * - Booking reservations
 * - Confirmations mapping
 */
export class BookingService {
  /**
   * Retrieves all active plans ordered by price.
   */
  static async getPlans(): Promise<Plan[]> {
    const { data, error } = await supabaseServer
      .from("plans")
      .select("*")
      .eq("is_active", true)
      .order("price_aud", { ascending: true });

    if (error) {
      console.error("BookingService.getPlans error:", error);
      throw new Error(`Failed to fetch plans: ${error.message}`);
    }
    return data || [];
  }

  /**
   * Retrieves a single plan by its ID.
   */
  static async getPlanById(id: string): Promise<Plan | null> {
    const { data, error } = await supabaseServer
      .from("plans")
      .select("*")
      .eq("id", id)
      .single();

    if (error) {
      console.error(`BookingService.getPlanById (${id}) error:`, error);
      return null;
    }
    return data;
  }

  /**
   * Retrieves a single plan by its slug.
   */
  static async getPlanBySlug(slug: string): Promise<Plan | null> {
    const { data, error } = await supabaseServer
      .from("plans")
      .select("*")
      .eq("slug", slug)
      .single();

    if (error) {
      console.error(`BookingService.getPlanBySlug (${slug}) error:`, error);
      return null;
    }
    return data;
  }

  /**
   * Retrieves all available consultation slots for a date and consultation
   * type (plan). Each plan (Phone / Online Video / In-Office) has its own
   * independent availability, so blocking a slot for one type does not
   * affect the others.
   */
  static async getAvailableSlots(date: string, planId: string): Promise<string[]> {
    const defaultSlots = [
      "09:00:00",
      "10:00:00",
      "11:00:00",
      "13:00:00",
      "14:00:00",
      "15:00:00",
      "16:00:00",
    ];

    // Reopen slots held by abandoned (expired) online checkouts.
    await this.releaseExpiredReservations();

    // Fetch admin-blocked slots from the availability table, scoped to this plan
    const { data, error } = await supabaseServer
      .from("availability")
      .select("time")
      .eq("date", date)
      .eq("plan_id", planId)
      .eq("is_booked", true);

    if (error) {
      console.error(`BookingService.getAvailableSlots (${date}, ${planId}) error:`, error);
      return defaultSlots;
    }

    // Fetch every non-cancelled booking for this date, across ALL consultation
    // types. There is only one consultant, so a Phone booking at 2pm must also
    // remove 2pm from Video/Office — not just from Phone's own availability.
    const { data: allBookings, error: bookingsError } = await supabaseServer
      .from("bookings")
      .select("time")
      .eq("date", date)
      .not("status", "eq", "cancelled");

    if (bookingsError) {
      console.error(`BookingService.getAvailableSlots (${date}) cross-type bookings error:`, bookingsError);
    }

    const bookedTimes = new Set([
      ...(data?.map((slot) => slot.time) || []),
      ...(allBookings?.map((b) => b.time) || []),
    ]);
    let availableSlots = defaultSlots.filter((time) => !bookedTimes.has(time));

    // Handle today's date filter (Australia/Melbourne timezone check)
    const melbourneNowStr = new Date().toLocaleString("en-US", { timeZone: "Australia/Melbourne" });
    const melbourneNow = new Date(melbourneNowStr);
    
    const yyyy = melbourneNow.getFullYear();
    const mm = String(melbourneNow.getMonth() + 1).padStart(2, "0");
    const dd = String(melbourneNow.getDate()).padStart(2, "0");
    const melbourneTodayStr = `${yyyy}-${mm}-${dd}`;

    if (date === melbourneTodayStr) {
      const twoHoursInMs = 2 * 60 * 60 * 1000;
      availableSlots = availableSlots.filter((timeStr) => {
        const [sh, sm, ss] = timeStr.split(":").map(Number);
        const slotDate = new Date(melbourneNow);
        slotDate.setHours(sh, sm, ss, 0);
        return (slotDate.getTime() - melbourneNow.getTime()) >= twoHoursInMs;
      });
    }

    return availableSlots;
  }

  /**
   * Stripe Checkout sessions are created with a 30-minute expiry. A pending
   * reservation older than this can no longer be paid for, so it is released.
   * Only rows created by online checkout (Stripe session ids start "cs_") are
   * touched — admin-created pending bookings have no session id and are never affected.
   */
  static readonly RESERVATION_TTL_MINUTES = 35;

  /** Cancels abandoned online-checkout reservations so their slots reopen. */
  static async releaseExpiredReservations(): Promise<void> {
    const cutoff = new Date(Date.now() - this.RESERVATION_TTL_MINUTES * 60 * 1000).toISOString();
    const { error } = await supabaseServer
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("status", "pending")
      .like("stripe_session_id", "cs_%")
      .lt("created_at", cutoff);

    if (error) {
      console.error("BookingService.releaseExpiredReservations error:", error);
    }
  }

  /**
   * Throws a user-facing error if the slot is admin-blocked for this
   * consultation type, or already held by ANY client (there is one consultant,
   * so a booking of any type blocks the same date+time for every type).
   */
  private static async assertSlotFree(date: string, time: string, planId: string): Promise<void> {
    const { data: slotData, error: slotError } = await supabaseServer
      .from("availability")
      .select("is_booked")
      .eq("date", date)
      .eq("time", time)
      .eq("plan_id", planId)
      .maybeSingle();

    if (slotError) {
      throw new Error(`Availability verify failed: ${slotError.message}`);
    }
    if (slotData && slotData.is_booked) {
      throw new UserFacingError(SLOT_TAKEN_MESSAGE);
    }

    const { data: crossTypeBookings, error: crossTypeError } = await supabaseServer
      .from("bookings")
      .select("id")
      .eq("date", date)
      .eq("time", time)
      .not("status", "eq", "cancelled")
      .limit(1);

    if (crossTypeError) {
      throw new Error(`Booking verify failed: ${crossTypeError.message}`);
    }
    if (crossTypeBookings && crossTypeBookings.length > 0) {
      throw new UserFacingError(SLOT_TAKEN_MESSAGE);
    }
  }

  /**
   * Race resolution after an insert. If two requests passed assertSlotFree()
   * at the same moment, both rows now exist; the EARLIEST active booking for
   * the slot wins and every later one cancels itself. Of any two racing
   * requests at least one is guaranteed to see the other, so at most one
   * survives. (The partial unique index migration makes this a hard database
   * guarantee once applied; this check protects until then.)
   *
   * @returns true if `bookingId` holds the slot, false if it lost and was cancelled.
   */
  private static async holdsSlot(bookingId: string, date: string, time: string): Promise<boolean> {
    const { data: active, error } = await supabaseServer
      .from("bookings")
      .select("id, created_at")
      .eq("date", date)
      .eq("time", time)
      .not("status", "eq", "cancelled")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    if (error) {
      throw new Error(`Booking race check failed: ${error.message}`);
    }
    if (!active || active.length <= 1 || active[0].id === bookingId) {
      return true;
    }

    await supabaseServer.from("bookings").update({ status: "cancelled" }).eq("id", bookingId);
    return false;
  }

  private static async markSlotBooked(booking: Pick<Booking, "date" | "time" | "plan_id">): Promise<void> {
    const { error } = await supabaseServer
      .from("availability")
      .upsert(
        { date: booking.date, time: booking.time, plan_id: booking.plan_id, is_booked: true },
        { onConflict: "date,time,plan_id" }
      );
    if (error) {
      console.error("BookingService.markSlotBooked availability upsert error:", error);
    }
  }

  /**
   * Inserts a new, already-paid (or free) booking and blocks the availability slot.
   */
  static async createBooking(bookingInput: Omit<Booking, "id" | "status" | "created_at">): Promise<Booking> {
    await this.releaseExpiredReservations();
    await this.assertSlotFree(bookingInput.date, bookingInput.time, bookingInput.plan_id);

    const { data, error } = await supabaseServer
      .from("bookings")
      .insert([
        {
          name: bookingInput.name,
          email: bookingInput.email,
          phone: bookingInput.phone,
          plan_id: bookingInput.plan_id,
          date: bookingInput.date,
          time: bookingInput.time,
          notes: bookingInput.notes,
          status: "confirmed",
          stripe_session_id: bookingInput.stripe_session_id,
        },
      ])
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new UserFacingError(SLOT_TAKEN_MESSAGE);
      }
      console.error("BookingService.createBooking insert error:", error);
      throw new Error(`Failed to create booking database entry: ${error.message}`);
    }

    if (!(await this.holdsSlot(data.id, data.date, data.time))) {
      throw new UserFacingError(SLOT_TAKEN_MESSAGE);
    }

    await this.markSlotBooked(data);

    // Auto-create the customer record (first booking with this email) and
    // the draft invoice for this booking.
    await CustomerService.getOrCreateFromBooking({
      name: data.name,
      email: data.email,
      phone: data.phone,
      bookingId: data.id,
    });
    await InvoiceService.createDraftInvoiceForBooking(data);

    return data;
  }

  /**
   * Holds a slot for an online checkout BEFORE the customer pays, so two
   * customers can never both pay for the same slot. Creates a 'pending'
   * booking tied to the Stripe session; finalizePaidBooking() confirms it when
   * payment succeeds, and it is released when the session expires unpaid.
   */
  static async reserveSlotForCheckout(input: {
    name: string;
    email: string;
    phone: string;
    plan_id: string;
    date: string;
    time: string;
    notes: string;
    stripe_session_id: string;
  }): Promise<Booking> {
    await this.releaseExpiredReservations();
    await this.assertSlotFree(input.date, input.time, input.plan_id);

    const { data, error } = await supabaseServer
      .from("bookings")
      .insert([{ ...input, status: "pending" }])
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new UserFacingError(SLOT_TAKEN_MESSAGE);
      }
      console.error("BookingService.reserveSlotForCheckout insert error:", error);
      throw new Error(`Failed to reserve booking slot: ${error.message}`);
    }

    if (!(await this.holdsSlot(data.id, data.date, data.time))) {
      throw new UserFacingError(SLOT_TAKEN_MESSAGE);
    }

    return data;
  }

  /** Releases the reservation for a Stripe session that ended unpaid. */
  static async cancelReservation(sessionId: string): Promise<void> {
    const { error } = await supabaseServer
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("stripe_session_id", sessionId)
      .eq("status", "pending");

    if (error) {
      console.error("BookingService.cancelReservation error:", error);
    }
  }

  /**
   * The single, idempotent place where a paid Stripe Checkout session becomes
   * a confirmed booking. Called by the Stripe webhook (authoritative) and by
   * the success page (fallback). Exactly one caller wins the pending→confirmed
   * transition, so the customer record, paid invoice and emails happen once.
   *
   * The session MUST come from Stripe (signature-verified webhook payload, or
   * stripe.checkout.sessions.retrieve) — never from the browser.
   *
   * @param opts.allowCreate  Create the booking when no reservation exists
   *        (sessions started before reservations were introduced). Webhook only.
   */
  static async finalizePaidBooking(
    session: Stripe.Checkout.Session,
    opts: { allowCreate: boolean }
  ): Promise<FinalizeResult> {
    if (session.payment_status !== "paid" || session.status !== "complete") {
      return "not_paid";
    }
    if (session.mode !== "payment" || (session.currency ?? "").toLowerCase() !== "aud") {
      console.error(`finalizePaidBooking: unexpected session mode/currency for ${session.id}`);
      return "invalid";
    }

    const metadata = session.metadata;
    if (!metadata?.name || !metadata.email || !metadata.date || !metadata.time || !metadata.planId) {
      console.error(`finalizePaidBooking: missing metadata on ${session.id}`);
      return "invalid";
    }

    const { data: existing, error: fetchError } = await supabaseServer
      .from("bookings")
      .select("*")
      .eq("stripe_session_id", session.id)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`finalizePaidBooking lookup failed: ${fetchError.message}`);
    }

    let booking: Booking;

    if (!existing) {
      if (!opts.allowCreate) return "not_found";
      // Legacy path: checkout started before slot reservations existed.
      try {
        booking = await this.createBooking({
          name: metadata.name,
          email: metadata.email,
          phone: metadata.phone || "",
          plan_id: metadata.planId,
          date: metadata.date,
          time: metadata.time,
          notes: metadata.notes || "",
          stripe_session_id: session.id,
        });
      } catch (err) {
        // A concurrent caller may have just created it for this same session.
        const { data: again } = await supabaseServer
          .from("bookings")
          .select("id, status")
          .eq("stripe_session_id", session.id)
          .maybeSingle();
        if (again && again.status !== "cancelled") return "already_processed";
        if (err instanceof UserFacingError) return "slot_unavailable";
        throw err;
      }
    } else {
      if (existing.status === "confirmed") return "already_processed";

      // The reservation was released (expiry cleanup ran before the payment
      // notification arrived). Re-confirm only if nobody else holds the slot.
      if (existing.status === "cancelled") {
        const { data: others, error: othersError } = await supabaseServer
          .from("bookings")
          .select("id")
          .eq("date", existing.date)
          .eq("time", existing.time)
          .not("status", "eq", "cancelled")
          .neq("id", existing.id)
          .limit(1);
        if (othersError) {
          throw new Error(`finalizePaidBooking slot check failed: ${othersError.message}`);
        }
        if (others && others.length > 0) return "slot_unavailable";
      }

      const { data: updated, error: updateError } = await supabaseServer
        .from("bookings")
        .update({ status: "confirmed" })
        .eq("id", existing.id)
        .in("status", ["pending", "cancelled"])
        .select("*")
        .maybeSingle();

      if (updateError) {
        if (updateError.code === "23505") return "slot_unavailable";
        throw new Error(`finalizePaidBooking confirm failed: ${updateError.message}`);
      }
      if (!updated) return "already_processed"; // another caller won the transition

      booking = updated;
      await this.markSlotBooked(booking);
      await CustomerService.getOrCreateFromBooking({
        name: booking.name,
        email: booking.email,
        phone: booking.phone,
        bookingId: booking.id,
      });
      await InvoiceService.createDraftInvoiceForBooking(booking);
    }

    await InvoiceService.markInvoicePaidAndSend(booking.id, {
      mode: "Stripe",
      referenceNumber: session.id,
      amount: session.amount_total ? session.amount_total / 100 : undefined,
    });

    const planName = metadata.planName || "Consultation";
    try {
      await sendBookingConfirmation(booking.email, booking.name, planName, booking.date, booking.time, booking.phone || "");
      await sendAdminAlert(booking.name, booking.email, planName, booking.date, booking.time, booking.phone || "", booking.notes || "");
    } catch (emailError) {
      console.error("finalizePaidBooking: email sending failed:", emailError);
    }

    return "confirmed";
  }

  /**
   * Cancels a booking and releases the slot.
   */
  static async cancelBooking(bookingId: string): Promise<boolean> {
    const { data: booking, error: fetchError } = await supabaseServer
      .from("bookings")
      .select("date, time, plan_id")
      .eq("id", bookingId)
      .single();

    if (fetchError) {
      console.error("BookingService.cancelBooking fetch error:", fetchError);
      return false;
    }

    // Update status to cancelled
    const { error: updateError } = await supabaseServer
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("id", bookingId);

    if (updateError) {
      console.error("BookingService.cancelBooking update error:", updateError);
      return false;
    }

    // Delete availability record to release slot for this consultation type
    const { error: deleteError } = await supabaseServer
      .from("availability")
      .delete()
      .eq("date", booking.date)
      .eq("time", booking.time)
      .eq("plan_id", booking.plan_id);

    if (deleteError) {
      console.error("BookingService.cancelBooking availability release error:", deleteError);
    }

    return true;
  }
}
