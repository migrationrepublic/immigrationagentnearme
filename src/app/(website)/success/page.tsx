"use client";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { CheckCircle2, Calendar as CalendarIcon, ArrowRight } from "lucide-react";
import { getCheckoutSession, handleSuccessfulPaymentAction } from "@/modules/crm/actions/booking";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";

export default function SuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const unwrappedParams = use(searchParams);
  const sessionId = unwrappedParams.session_id;
  const [session, setSession] = useState<{
    metadata?: { planName?: string; name?: string; date?: string; time?: string } | null;
  } | null>(null);
  const [loading, setLoading] = useState(!!sessionId);

  useEffect(() => {
    if (sessionId) {
      Promise.all([
        handleSuccessfulPaymentAction(sessionId),
        getCheckoutSession(sessionId),
      ])
        .then(([, sessionData]) => {
          setSession(sessionData);
          setLoading(false);
        })
        .catch(() => {
          setLoading(false);
        });
    }
  }, [sessionId]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />
      <main className="flex-grow flex items-center justify-center px-4 py-16">
        <div className="max-w-2xl w-full bg-white rounded-md p-8 md:p-10 border-2 border-[#012269] text-center">
          <div className="icon-outline-glass w-14 h-14 mx-auto mb-5">
            <CheckCircle2 className="w-7 h-7 text-[#E40229]" />
          </div>

          <p className="text-xs font-bold uppercase tracking-widest text-[#E40229] mb-2">
            Confirmation
          </p>
          <h1 className="text-3xl font-extrabold text-[#012269] mb-3 tracking-tight">
            Consultation Booking Confirmed
          </h1>
          <p className="text-base text-black mb-8">
            Thank you for choosing Migration Republic. A confirmation email has been sent to your inbox.
          </p>

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-[#012269]" />
            </div>
          ) : session && session.metadata ? (
            <div className="bg-white rounded-md p-6 mb-8 text-left border border-gray-200">
              <h2 className="text-xs font-bold text-[#012269] uppercase tracking-widest mb-4 flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-[#E40229]" />
                Booking Summary
              </h2>

              <div className="grid sm:grid-cols-2 gap-5 text-sm">
                <div>
                  <span className="text-xs font-bold text-[#E40229] uppercase block mb-0.5">
                    Consultation
                  </span>
                  <span className="font-bold text-[#012269]">
                    {session.metadata.planName}
                  </span>
                </div>
                <div>
                  <span className="text-xs font-bold text-[#E40229] uppercase block mb-0.5">
                    Client Name
                  </span>
                  <span className="font-bold text-[#012269]">
                    {session.metadata.name}
                  </span>
                </div>
                <div>
                  <span className="text-xs font-bold text-[#E40229] uppercase block mb-0.5">
                    Date & Time
                  </span>
                  <span className="font-bold text-[#012269]">
                    {session.metadata.date} @ {session.metadata.time}
                  </span>
                </div>
                <div>
                  <span className="text-xs font-bold text-[#E40229] uppercase block mb-0.5">
                    Status
                  </span>
                  <span className="font-bold text-[#012269]">
                    Paid & Confirmed
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 bg-[#012269] hover:bg-[#011a52] text-white font-semibold px-8 py-3.5 rounded-md text-sm transition-colors"
          >
            Return to Home <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
