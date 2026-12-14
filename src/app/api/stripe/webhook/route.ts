import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { supabaseServer } from "@/lib/supabase/admin";
import { BookingService } from "@/modules/crm/services/booking.service";
import Stripe from "stripe";
import { env } from "@/config/env";

export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;


  // -------------------------------
  // Validate Required Values
  // -------------------------------
  if (!sig) {
    console.error("Missing Stripe signature");
    return NextResponse.json(
      { error: "Missing Stripe signature" },
      { status: 400 }
    );
  }

  if (!webhookSecret) {
    console.error("Missing webhook secret");
    return NextResponse.json(
      { error: "Webhook secret not configured" },
      { status: 500 }
    );
  }

  let event: Stripe.Event;

  // -------------------------------
  // Verify Stripe Webhook
  // -------------------------------
  try {
    event = stripe.webhooks.constructEvent(
      body,
      sig,
      webhookSecret
    );
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Unknown error";

    console.error("Webhook verification failed:", errorMessage);

    return NextResponse.json(
      { error: `Webhook Error: ${errorMessage}` },
      { status: 400 }
    );
  }

  const eventId = event.id;

  // -------------------------------
  // Check Duplicate Event
  // -------------------------------
  const { data: existingEvent, error: existingEventError } =
    await supabaseServer
      .from("stripe_events")
      .select("id")
      .eq("id", eventId)
      .maybeSingle();

  if (existingEventError) {
    console.error(
      "Error checking existing event:",
      existingEventError
    );

    // If the table 'stripe_events' is missing from the database, log a warning but proceed
    // so we don't completely block booking creation and email delivery.
    if (existingEventError.code === "PGRST205" || existingEventError.message?.includes("stripe_events")) {
      console.warn("WARNING: 'stripe_events' table does not exist in Supabase. Processing event anyway.");
    } else {
      return NextResponse.json(
        { error: "Database error" },
        { status: 500 }
      );
    }
  }

  if (existingEvent) {
    console.log(`Duplicate event skipped: ${eventId}`);

    return NextResponse.json({ received: true });
  }

  // -------------------------------
  // Paid checkout -> confirmed booking. "completed" covers card payments;
  // "async_payment_succeeded" covers delayed payment methods.
  // -------------------------------
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;

    try {
      const result = await BookingService.finalizePaidBooking(session, { allowCreate: true });

      if (result === "invalid") {
        return NextResponse.json({ error: "Invalid session" }, { status: 400 });
      }
      if (result === "slot_unavailable") {
        console.error(
          `PAID BUT SLOT UNAVAILABLE — needs manual follow-up/refund. Session ${session.id} (${session.metadata?.date} ${session.metadata?.time})`
        );
        return NextResponse.json({ error: "Slot already booked" }, { status: 409 });
      }
      // "not_paid": e.g. a delayed payment method — wait for async_payment_succeeded.
      if (result === "confirmed" || result === "already_processed") {
        await recordEvent(eventId);
      }
      console.log(`Checkout ${session.id} webhook result: ${result}`);
      return NextResponse.json({ received: true });
    } catch (error) {
      console.error("Webhook processing failed:", error);
      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  }

  // -------------------------------
  // Checkout ended unpaid -> release the reserved slot immediately
  // -------------------------------
  if (
    event.type === "checkout.session.expired" ||
    event.type === "checkout.session.async_payment_failed"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    await BookingService.cancelReservation(session.id);
    await recordEvent(eventId);
    return NextResponse.json({ received: true });
  }

  // -------------------------------
  // Ignore Other Events
  // -------------------------------
  return NextResponse.json({ received: true });
}

/** Saves a processed event id for idempotency (after successful processing). */
async function recordEvent(eventId: string) {
  const { error } = await supabaseServer.from("stripe_events").insert([{ id: eventId }]);
  if (error) {
    console.error("Failed to save event ID:", error);
  }
}
