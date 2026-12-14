"use client";

import React, { useState, useEffect, use } from "react";
import {
  getPlan,
  getPlanBySlug,
  getAvailableSlots,
} from "@/modules/crm/actions/booking";
import dynamic from "next/dynamic";
import TimeSlots from "@/components/website/booking/TimeSlots";
import BookingForm from "@/components/website/booking/BookingForm";
import { format, startOfDay, addDays } from "date-fns";
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Calendar as CalendarIcon,
  Clock,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { Plan } from "@/types";
import Link from "next/link";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";

const Calendar = dynamic(() => import("@/components/website/booking/Calendar"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[320px] border border-gray-200 rounded-md bg-white" />
  ),
});

export default function BookPlanPage({
  params,
}: {
  params: Promise<{ plan: string }>;
}) {
  const unwrappedParams = use(params);
  const planId = unwrappedParams.plan;

  const [plan, setPlan] = useState<Plan | null>(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [slots, setSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);

  useEffect(() => {
    const today = startOfDay(new Date());
    setSelectedDate(today.getDay() === 0 ? addDays(today, 1) : today);
  }, []);

  useEffect(() => {
    async function fetchPlan() {
      let p = await getPlanBySlug(planId);
      if (!p) {
        p = await getPlan(planId);
      }

      if (p) setPlan(p);
      else
        setPlan({
          id: planId,
          name: "Selected Consultation",
          price_aud: 11500,
          duration_minutes: 30,
        });
      setLoadingPlan(false);
    }
    fetchPlan();
  }, [planId]);

  useEffect(() => {
    if (!selectedDate || !plan) return;
    async function fetchSlots() {
      setLoadingSlots(true);
      setSelectedTime(null);
      const formattedDate = format(selectedDate!, "yyyy-MM-dd");
      const availableSlots = await getAvailableSlots(formattedDate, plan!.id);
      setSlots(availableSlots);
      setLoadingSlots(false);
    }
    fetchSlots();
  }, [selectedDate, plan]);

  if (loadingPlan) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Navbar />
        <div className="flex-grow flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#012269]" />
        </div>
        <Footer />
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-black">
        <Navbar />
        <div className="flex-grow flex flex-col items-center justify-center text-center px-4 py-20">
          <h1 className="text-3xl font-extrabold text-[#012269] mb-4">
            Plan Not Found
          </h1>
          <p className="text-black mb-8 max-w-md">
            We couldn&apos;t find the consultation plan you&apos;re looking for.
          </p>
          <Link href="/book-consultation" className="btn-primary">
            View All Consultation Plans
          </Link>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />

      <main className="flex-grow">
        <section className="bg-white border-b border-gray-200 py-10 md:py-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <Link
              href="/book-consultation"
              className="inline-flex items-center text-[#012269] hover:text-[#E40229] transition-colors mb-4 text-xs font-bold uppercase tracking-wider"
            >
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Back to Consultation Plans
            </Link>
            <p className="text-xs font-bold uppercase tracking-widest text-[#E40229] mb-1">
              Schedule Appointment
            </p>
            <h1 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-tight">
              Book Your {plan.name}
            </h1>
          </div>
        </section>

        <section className="py-12 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-[1fr_360px] gap-8 items-start">
              <div className="card-glass border p-5 sm:p-8">
                {/* Step Progress */}
                <div className="flex items-center gap-4 mb-8 pb-6 border-b border-gray-200">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold ${
                        step === 1
                          ? "bg-[#E40229] text-white"
                          : "bg-[#012269] text-white"
                      }`}
                    >
                      {step > 1 ? <CheckCircle2 className="w-4 h-4" /> : "1"}
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#012269]">
                      Select Time
                    </span>
                  </div>
                  <div className="flex-grow h-px bg-gray-200" />
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold border ${
                        step === 2
                          ? "bg-[#E40229] text-white border-[#E40229]"
                          : "bg-white text-[#012269] border-gray-300"
                      }`}
                    >
                      2
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#012269]">
                      Your Details
                    </span>
                  </div>
                </div>

                {step === 1 && (
                  <div className="space-y-8">
                    <section>
                      <h2 className="text-lg font-bold text-[#012269] mb-4 flex items-center gap-2">
                        <CalendarIcon className="w-4 h-4 text-[#E40229]" />
                        1. Choose a Date
                      </h2>
                      <Calendar
                        selectedDate={selectedDate}
                        onSelectDate={setSelectedDate}
                      />
                    </section>

                    {selectedDate && (
                      <section>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                          <h2 className="text-lg font-bold text-[#012269] flex items-center gap-2">
                            <Clock className="w-4 h-4 text-[#E40229]" />
                            2. Available Times for {format(selectedDate, "MMMM d")}
                          </h2>
                          <span className="text-xs font-semibold text-[#E40229]">
                            Melbourne Time (AEST/AEDT)
                          </span>
                        </div>
                        <TimeSlots
                          slots={slots}
                          selectedTime={selectedTime}
                          onSelectTime={setSelectedTime}
                          isLoading={loadingSlots}
                        />
                      </section>
                    )}

                    {selectedTime && (
                      <div className="pt-6 flex justify-end border-t border-gray-200">
                        <button
                          type="button"
                          onClick={() => setStep(2)}
                          className="btn-red-glass inline-flex items-center gap-2 px-8 py-3.5 text-sm cursor-pointer"
                        >
                          Confirm Time & Continue
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {step === 2 && selectedDate && selectedTime && (
                  <div>
                    <h2 className="text-xl font-bold text-[#012269] mb-6">
                      Enter Your Information
                    </h2>
                    <BookingForm
                      planId={plan.id}
                      date={format(selectedDate, "yyyy-MM-dd")}
                      time={selectedTime}
                      onBack={() => setStep(1)}
                    />
                  </div>
                )}
              </div>

              <aside className="space-y-6">
                <div className="card-glass p-6 border space-y-4">
                  <div className="border-b border-gray-200 pb-3">
                    <p className="text-xs font-bold uppercase tracking-widest text-[#E40229]">
                      Booking Summary
                    </p>
                    <h3 className="text-lg font-bold text-[#012269]">
                      {plan.name}
                    </h3>
                  </div>

                  <div className="space-y-3 text-sm">
                    {plan.slug === "in-office-consultation" && (
                      <div className="flex justify-between gap-4">
                        <span className="text-black">Address</span>
                        <span className="font-bold text-[#012269] text-right">
                          470 St Kilda Rd, Melbourne VIC 3004
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between items-center">
                      <span className="text-black">Duration</span>
                      <span className="font-bold text-[#012269]">
                        {plan.duration_minutes} Minutes
                      </span>
                    </div>

                    {selectedDate && (
                      <div className="flex justify-between items-center">
                        <span className="text-black">Date</span>
                        <span className="font-bold text-[#012269]">
                          {format(selectedDate, "MMMM d, yyyy")}
                        </span>
                      </div>
                    )}

                    {selectedTime && (
                      <div className="flex justify-between items-center">
                        <span className="text-black">Selected Time</span>
                        <span className="font-bold text-[#E40229]">
                          {(() => {
                            const [h, m] = selectedTime.split(":");
                            let hour = parseInt(h, 10);
                            const ampm = hour >= 12 ? "PM" : "AM";
                            hour = hour % 12 || 12;
                            return `${hour}:${m} ${ampm}`;
                          })()}
                        </span>
                      </div>
                    )}

                    <div className="pt-4 border-t border-gray-200 flex justify-between items-baseline">
                      <span className="text-xs font-bold uppercase tracking-wider text-black">
                        Total (Incl. GST)
                      </span>
                      <span className="text-2xl font-extrabold text-[#012269]">
                        ${(plan.price_aud / 100).toFixed(2)} AUD
                      </span>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-gray-200 flex items-center gap-3 text-xs text-black">
                    <ShieldCheck className="w-5 h-5 text-[#E40229] shrink-0" />
                    <span>
                      <strong className="text-[#012269]">MARN 2518961</strong> · Regulated MARA Agent
                    </span>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
