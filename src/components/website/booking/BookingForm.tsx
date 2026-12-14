"use client";

import React, { useState } from "react";
import { createCheckoutSession } from "@/modules/crm/actions/booking";
import { Loader2, ArrowLeft, ShieldCheck } from "lucide-react";

interface BookingFormProps {
  planId: string;
  date: string;
  time: string;
  onBack: () => void;
}

export default function BookingForm({
  planId,
  date,
  time,
  onBack,
}: BookingFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const name = formData.get("name") as string;
    const email = formData.get("email") as string;
    const phone = formData.get("phone") as string;
    const notes = formData.get("notes") as string;

    try {
      const result = await createCheckoutSession({
        planId,
        date,
        time,
        name,
        email,
        phone,
        notes,
      });

      if (result.error) {
        setError(result.error);
        setIsSubmitting(false);
      } else if (result.url) {
        window.location.href = result.url;
      }
    } catch {
      setError("An unexpected error occurred. Please try again.");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="w-full">
      {error && (
        <div className="mb-6 p-4 bg-white border border-[#E40229] text-[#E40229] rounded-md text-sm font-semibold">
          {error}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-5">
        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="name"
              className="block text-xs font-bold uppercase tracking-wider text-[#012269]"
            >
              Full Name *
            </label>
            <input
              type="text"
              id="name"
              name="name"
              required
              className="w-full px-3.5 py-2.5 rounded-md border border-gray-300 focus:border-[#012269] outline-none text-sm text-black bg-white"
              placeholder="Your full name"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="phone"
              className="block text-xs font-bold uppercase tracking-wider text-[#012269]"
            >
              Phone Number *
            </label>
            <input
              type="tel"
              id="phone"
              name="phone"
              required
              className="w-full px-3.5 py-2.5 rounded-md border border-gray-300 focus:border-[#012269] outline-none text-sm text-black bg-white"
              placeholder="+61 400 000 000"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="email"
            className="block text-xs font-bold uppercase tracking-wider text-[#012269]"
          >
            Email Address *
          </label>
          <input
            type="email"
            id="email"
            name="email"
            required
            className="w-full px-3.5 py-2.5 rounded-md border border-gray-300 focus:border-[#012269] outline-none text-sm text-black bg-white"
            placeholder="email@example.com"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="notes"
            className="block text-xs font-bold uppercase tracking-wider text-[#012269]"
          >
            Visa Case Summary (Optional)
          </label>
          <textarea
            id="notes"
            name="notes"
            rows={4}
            className="w-full px-3.5 py-2.5 rounded-md border border-gray-300 focus:border-[#012269] outline-none text-sm text-black bg-white resize-y"
            placeholder="E.g. Subclass 482 sponsorship, Partner Visa 820/801, or Skilled Migration assessment..."
          />
        </div>

        <div className="pt-4 flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onBack}
            className="btn-outline-glass px-6 py-3 text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-red-glass flex-1 disabled:opacity-60 py-3 px-6 text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Securing Your Spot...
              </>
            ) : (
              <>
                Secure Booking & Pay
                <ShieldCheck className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

        <p className="text-xs text-black pt-1">
          By proceeding, you agree to our terms of service and privacy policy.
        </p>
      </form>
    </div>
  );
}
