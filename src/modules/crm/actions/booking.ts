"use server";

import { BookingService } from "@/modules/crm/services/booking.service";
import { EmailService } from "@/modules/notifications/email.service";
import { InvoiceService } from "@/modules/crm/services/invoice.service";
import { stripe } from "@/lib/stripe";
import { z } from "zod";
import { headers } from "next/headers";
import { env } from "@/config/env";
import { UserFacingError, toUserMessage } from "@/lib/errors";

// Define the schema for booking input
const BookingSchema = z.object({
  planId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Please choose a valid date."),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Please choose a valid time.")
    .transform((t) => (t.length === 5 ? `${t}:00` : t)),
  name: z.string().min(2, "Name is required"),
  email: z.string().email("Invalid email address"),
  phone: z.string().min(5, "Phone number is required"),
  notes: z.string().optional(),
});

export type BookingInput = z.input<typeof BookingSchema>;

const CHECKOUT_FALLBACK = "We couldn't start your booking. Please try again.";

/** Today's date in Melbourne as YYYY-MM-DD (the business's timezone). */
function melbourneToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" }).format(new Date());
}

export async function getPlans() {
  try {
    return await BookingService.getPlans();
  } catch (error) {
    console.error("Action getPlans error:", error);
    return [];
  }
}

export async function getPlan(id: string) {
  try {
    return await BookingService.getPlanById(id);
  } catch (error) {
    console.error("Action getPlan error:", error);
    return null;
  }
}

export async function getPlanBySlug(slug: string) {
  try {
    return await BookingService.getPlanBySlug(slug);
  } catch (error) {
    console.error("Action getPlanBySlug error:", error);
    return null;
  }
}

export async function getAvailableSlots(date: string, planId: string) {
  try {
    return await BookingService.getAvailableSlots(date, planId);
  } catch (error) {
    console.error("Action getAvailableSlots error:", error);
    return [];
  }
}

export async function createCheckoutSession(input: BookingInput) {
  try {
    const validatedData = BookingSchema.parse(input);

    // 1. Plan must exist and be on sale
    const plan = await BookingService.getPlanById(validatedData.planId);
    if (!plan || (plan as { is_active?: boolean }).is_active === false) {
      throw new UserFacingError("This consultation type is not available. Please choose another.");
    }

    // 2. The requested slot must be a real, currently-open slot for this plan
    //    (not in the past, not blocked, not booked by anyone, 2h notice today).
    if (validatedData.date < melbourneToday()) {
      throw new UserFacingError("Please choose a date in the future.");
    }
    const openSlots = await BookingService.getAvailableSlots(validatedData.date, plan.id);
    if (!openSlots.includes(validatedData.time)) {
      throw new UserFacingError("Sorry, this time slot is no longer available. Please choose another time.");
    }

    const host = (await headers()).get("host");
    const protocol = process.env.NODE_ENV === "development" ? "http" : "https";
    const appUrl = env.APP_URL || `${protocol}://${host}`;
    const hasStripeKey = !!env.STRIPE_KEY && env.STRIPE_KEY.startsWith("sk_");
    const isFreePlan = plan.price_aud === 0;
    // Skipping payment is only allowed for genuinely free plans, or in local
    // development without Stripe keys. A missing/misconfigured key in
    // production must NEVER create a paid booking for free.
    const devBypass = !hasStripeKey && process.env.NODE_ENV !== "production";

    if (!isFreePlan && !hasStripeKey && !devBypass) {
      console.error("createCheckoutSession: STRIPE_SECRET_KEY is missing or invalid in production.");
      throw new UserFacingError("Online booking is temporarily unavailable. Please contact us to book your consultation.");
    }

    if (isFreePlan || devBypass) {
      const mockSessionId = "mock_session_" + Math.random().toString(36).substring(7);

      const freeBooking = await BookingService.createBooking({
        name: validatedData.name,
        email: validatedData.email,
        phone: validatedData.phone,
        plan_id: validatedData.planId,
        date: validatedData.date,
        time: validatedData.time,
        notes: validatedData.notes || "",
        stripe_session_id: mockSessionId,
      });

      // No payment is taken in this path — mark the auto-generated invoice
      // settled and email the client their receipt.
      await InvoiceService.markInvoicePaidAndSend(freeBooking.id, {
        mode: isFreePlan ? "Free Plan" : "Bypass Checkout (development)",
        referenceNumber: mockSessionId,
        amount: plan.price_aud / 100,
      });

      await EmailService.sendBookingConfirmation(
        validatedData.email,
        validatedData.name,
        plan.name,
        validatedData.date,
        validatedData.time,
        validatedData.phone
      );

      await EmailService.sendAdminBookingAlert(
        validatedData.name,
        validatedData.email,
        plan.name,
        validatedData.date,
        validatedData.time,
        validatedData.phone,
        validatedData.notes
      );

      return { url: `${appUrl}/success?session_id=${mockSessionId}` };
    }

    // 3. NORMAL STRIPE FLOW. The session expires after 30 minutes (Stripe's
    //    minimum); the slot is reserved for exactly that window.
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: validatedData.email,
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      line_items: [
        {
          price_data: {
            currency: "aud",
            product_data: {
              name: `Consultation: ${plan.name}`,
              description: `${plan.duration_minutes} minutes consultation on ${validatedData.date} at ${validatedData.time}`,
            },
            unit_amount: plan.price_aud,
          },
          quantity: 1,
        },
      ],
      metadata: {
        planId: validatedData.planId,
        planName: plan.name,
        date: validatedData.date,
        time: validatedData.time,
        name: validatedData.name,
        email: validatedData.email,
        phone: validatedData.phone,
        notes: (validatedData.notes || "").substring(0, 490),
      },
      success_url: `${appUrl}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/book/${plan.id}?canceled=true`,
      allow_promotion_codes: true,
    });

    if (!session.url) {
      throw new Error("Stripe did not return a checkout URL.");
    }

    // 4. Hold the slot BEFORE the customer pays, so two customers can never
    //    both pay for the same time. If someone else got it first, kill the
    //    Stripe session so it can't be paid.
    try {
      await BookingService.reserveSlotForCheckout({
        name: validatedData.name,
        email: validatedData.email,
        phone: validatedData.phone,
        plan_id: validatedData.planId,
        date: validatedData.date,
        time: validatedData.time,
        notes: validatedData.notes || "",
        stripe_session_id: session.id,
      });
    } catch (reserveError) {
      await stripe.checkout.sessions
        .expire(session.id)
        .catch((e) => console.error("createCheckoutSession: failed to expire session", session.id, e));
      throw reserveError;
    }

    return { url: session.url };
  } catch (error) {
    console.error("Checkout error:", error);
    return { error: toUserMessage(error, CHECKOUT_FALLBACK) };
  }
}

/** Only real Stripe Checkout session ids are ever looked up. */
const StripeSessionIdSchema = z.string().regex(/^cs_[A-Za-z0-9_]+$/);

/**
 * Returns only the booking summary the success page displays — never the full
 * Stripe session (which contains the customer's contact details).
 */
export async function getCheckoutSession(sessionIdInput: string) {
  try {
    const sessionId = StripeSessionIdSchema.parse(sessionIdInput);
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    return {
      payment_status: session.payment_status,
      metadata: {
        planName: session.metadata?.planName,
        name: session.metadata?.name,
        date: session.metadata?.date,
        time: session.metadata?.time,
      },
    };
  } catch (error) {
    console.error("Error retrieving session:", error);
    return null;
  }
}

/**
 * Success-page fallback in case the Stripe webhook is delayed. Payment status
 * is always re-fetched from Stripe; the booking is confirmed through the same
 * idempotent path the webhook uses, so emails are never sent twice.
 */
export async function handleSuccessfulPaymentAction(sessionIdInput: string) {
  try {
    const parsed = StripeSessionIdSchema.safeParse(sessionIdInput);
    if (!parsed.success) {
      return { success: false, error: "Invalid checkout session." };
    }

    const session = await stripe.checkout.sessions.retrieve(parsed.data);
    const result = await BookingService.finalizePaidBooking(session, { allowCreate: false });

    if (result === "confirmed" || result === "already_processed") {
      return { success: true };
    }
    if (result === "slot_unavailable") {
      console.error(`PAID BUT SLOT UNAVAILABLE — needs manual follow-up/refund. Session ${session.id}`);
    }
    // "not_found": the webhook will create the booking (legacy sessions).
    return { success: false, error: `Booking not finalised (${result}).` };
  } catch (error) {
    console.error("Backup booking processing failed:", error);
    return { success: false, error: toUserMessage(error, "We couldn't confirm your booking yet.") };
  }
}
