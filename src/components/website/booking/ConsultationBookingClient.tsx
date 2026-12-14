"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { format, startOfDay, addDays } from "date-fns";
import {
  Calendar as CalendarIcon,
  Clock,
  Check,
  ShieldCheck,
  MapPin,
  Phone,
  Video,
  Building2,
  ArrowRight,
} from "lucide-react";
import { Plan } from "@/types";
import { getAvailableSlots } from "@/modules/crm/actions/booking";
import TimeSlots from "@/components/website/booking/TimeSlots";
import BookingForm from "@/components/website/booking/BookingForm";

const Calendar = dynamic(() => import("@/components/website/booking/Calendar"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[320px] border border-gray-200 rounded-md bg-white" />
  ),
});

interface ConsultationBookingClientProps {
  plans: Plan[];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getPlanMeta(slug?: string, name?: string) {
  const key = (slug || name || "").toLowerCase();
  if (key.includes("phone")) {
    return {
      tag: "Quick Assessment",
      icon: Phone,
      description: "Focused 30-minute telephone consultation anywhere in Australia or overseas.",
      bullets: [
        "Direct discussion with a MARA registered agent",
        "Initial visa pathway & eligibility overview",
        "Clear next steps and fee guidance",
      ],
    };
  }
  if (key.includes("office")) {
    return {
      tag: "Melbourne CBD",
      icon: Building2,
      description: "Face-to-face consultation at 470 St Kilda Road, Melbourne VIC 3004.",
      bullets: [
        "In-person document and visa history review",
        "Tailored migration strategy and timeline",
        "Written fixed-fee engagement proposal",
      ],
    };
  }
  return {
    tag: "Most Popular",
    icon: Video,
    description: "One-on-one video consultation with screen sharing for document review.",
    bullets: [
      "30-minute video session via Microsoft Teams / Zoom",
      "Comprehensive case & points assessment",
      "Actionable visa roadmap and cost breakdown",
    ],
  };
}

export default function ConsultationBookingClient({
  plans,
}: ConsultationBookingClientProps) {
  const defaultIndex = plans.length > 1 ? 1 : 0;
  const [selectedPlan, setSelectedPlan] = useState<Plan>(plans[defaultIndex]);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [slots, setSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);

  const isLivePlan = UUID_REGEX.test(selectedPlan.id);

  useEffect(() => {
    const today = startOfDay(new Date());
    setSelectedDate(today.getDay() === 0 ? addDays(today, 1) : today);
  }, []);

  useEffect(() => {
    if (!selectedDate || !selectedPlan || !isLivePlan) return;
    let cancelled = false;
    async function fetchSlots() {
      setLoadingSlots(true);
      setSelectedTime(null);
      const formattedDate = format(selectedDate!, "yyyy-MM-dd");
      const available = await getAvailableSlots(formattedDate, selectedPlan.id);
      if (!cancelled) {
        setSlots(available);
        setLoadingSlots(false);
      }
    }
    fetchSlots();
    return () => {
      cancelled = true;
    };
  }, [selectedDate, selectedPlan, isLivePlan]);

  const handleSelectPlan = (plan: Plan) => {
    setSelectedPlan(plan);
    setSelectedTime(null);
    setStep(1);
    const el = document.getElementById("booking-scheduler");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-16">
      {/* Step A: Consultation Plans */}
      <div>
        <div className="mb-8 space-y-1.5">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#E40229]">
            Step 01 · Choose Consultation Type
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#012269] tracking-tight">
            Select Your Consultation Format
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-6 pt-3">
          {plans.map((plan) => {
            const isSelected = selectedPlan.id === plan.id;
            const meta = getPlanMeta(plan.slug, plan.name);
            const Icon = meta.icon;

            return (
              <div
                key={plan.id}
                className={`card-glass relative rounded-md pt-8 pb-6 px-6 sm:px-7 flex flex-col justify-between transition-all ${
                  isSelected
                    ? "border-2 border-[#012269]"
                    : "border hover:border-[#012269]"
                }`}
              >
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                  <span className={`text-[10px] font-extrabold uppercase tracking-[0.16em] px-4 py-1 rounded-sm whitespace-nowrap text-white ${
                    isSelected ? "bg-[#E40229]" : "bg-[#012269]"
                  }`}>
                    {meta.tag}
                  </span>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <div className="icon-navy-glass w-10 h-10">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#E40229]">
                      {plan.duration_minutes} Minutes
                    </span>
                  </div>

                  <h3 className="text-xl font-bold text-[#012269] mb-1.5">
                    {plan.name}
                  </h3>
                  <p className="text-sm text-black mb-5 leading-relaxed">
                    {meta.description}
                  </p>

                  <div className="pb-5 mb-5 border-b border-gray-200 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-[#012269] tabular-nums">
                      ${(plan.price_aud / 100).toFixed(2)}
                    </span>
                    <span className="text-xs font-bold text-black">
                      AUD (incl. GST)
                    </span>
                  </div>

                  <ul className="space-y-2.5 mb-6 text-sm text-black">
                    {meta.bullets.map((bullet, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#E40229] shrink-0 mt-0.5" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectPlan(plan)}
                  className={`w-full py-3 px-4 text-sm cursor-pointer ${
                    isSelected
                      ? "btn-red-glass"
                      : "btn-outline-glass"
                  }`}
                >
                  {isSelected ? "Selected Plan" : "Select This Plan"}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Step B: Scheduler & Form */}
      <div id="booking-scheduler" className="scroll-mt-24">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-widest text-[#E40229] mb-1">
            Step 02 · Schedule & Confirm
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#012269] tracking-tight">
            Book Your {selectedPlan.name}
          </h2>
        </div>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Main Scheduler */}
          <div className="lg:col-span-8 pt-4">
            <div className="relative card-glass border rounded-md pt-8 pb-6 px-6 sm:px-8">
              <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                <span className="brand-tab-pill whitespace-nowrap">
                  Schedule Time Slot
                </span>
              </div>
            {!isLivePlan ? (
              <div className="space-y-4">
                <p className="text-xs font-bold uppercase tracking-widest text-[#E40229]">
                  Direct Appointment Request
                </p>
                <h3 className="text-xl font-bold text-[#012269]">
                  Request Your {selectedPlan.name}
                </h3>
                <p className="text-sm sm:text-base text-black leading-relaxed">
                  Online calendar slots are currently syncing. Submit your preferred date and visa details through our contact form or call{" "}
                  <a href="tel:+61435321219" className="text-[#012269] font-bold underline">
                    +61 435 321 219
                  </a>{" "}
                  to confirm your appointment immediately.
                </p>
                <div className="pt-2 flex flex-wrap gap-3">
                  <Link
                    href="/contact"
                    className="btn-red-glass inline-flex items-center gap-2 px-6 py-3 text-sm"
                  >
                    Request Appointment Online <ArrowRight className="w-4 h-4" />
                  </Link>
                  <a
                    href="tel:+61435321219"
                    className="btn-outline-glass inline-flex items-center gap-2 px-6 py-3 text-sm"
                  >
                    Call +61 435 321 219
                  </a>
                </div>
              </div>
            ) : (
              <>
                {/* Step Indicators */}
                <div className="flex items-center gap-4 pb-6 mb-6 border-b border-gray-200">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className={`flex items-center gap-2 text-xs sm:text-sm font-bold cursor-pointer ${
                      step === 1 ? "text-[#E40229]" : "text-[#012269]"
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-md flex items-center justify-center text-xs ${
                        step === 1
                          ? "bg-[#E40229] text-white"
                          : "bg-[#012269] text-white"
                      }`}
                    >
                      1
                    </span>
                    Choose Date & Time
                  </button>
                  <span className="h-px flex-grow bg-gray-200" />
                  <div
                    className={`flex items-center gap-2 text-xs sm:text-sm font-bold ${
                      step === 2 ? "text-[#E40229]" : "text-black"
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-md flex items-center justify-center text-xs border ${
                        step === 2
                          ? "bg-[#E40229] text-white border-[#E40229]"
                          : "bg-white text-[#012269] border-gray-300"
                      }`}
                    >
                      2
                    </span>
                    Your Details & Payment
                  </div>
                </div>

                {step === 1 && (
                  <div className="space-y-8">
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-[#012269] mb-4 flex items-center gap-2">
                        <CalendarIcon className="w-4 h-4 text-[#E40229]" />
                        1. Select a Date
                      </h3>
                      <Calendar
                        selectedDate={selectedDate}
                        onSelectDate={setSelectedDate}
                      />
                    </div>

                    {selectedDate && (
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                          <h3 className="text-base sm:text-lg font-bold text-[#012269] flex items-center gap-2">
                            <Clock className="w-4 h-4 text-[#E40229]" />
                            2. Available Times for {format(selectedDate, "MMMM d, yyyy")}
                          </h3>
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
                      </div>
                    )}

                    {selectedTime && (
                      <div className="pt-6 border-t border-gray-200 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setStep(2)}
                          className="btn-red-glass inline-flex items-center gap-2 px-8 py-3.5 text-sm sm:text-base cursor-pointer"
                        >
                          Continue to Your Details <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {step === 2 && selectedDate && selectedTime && (
                  <div>
                    <h3 className="text-xl font-bold text-[#012269] mb-6">
                      Enter Your Contact Details
                    </h3>
                    <BookingForm
                      planId={selectedPlan.id}
                      date={format(selectedDate, "yyyy-MM-dd")}
                      time={selectedTime}
                      onBack={() => setStep(1)}
                    />
                  </div>
                )}
              </>
            )}
            </div>
          </div>

          {/* Summary Sidebar */}
          <aside className="lg:col-span-4 space-y-6 pt-4">
            <div className="relative card-glass border rounded-md pt-8 pb-6 px-6 space-y-4">
              <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                <span className="brand-tab-pill whitespace-nowrap">
                  Booking Summary
                </span>
              </div>
              <div className="border-b border-[#012269]/12 pb-3">
                <h3 className="text-lg font-extrabold text-[#012269]">
                  {selectedPlan.name}
                </h3>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-black">Duration</span>
                  <span className="font-bold text-[#012269]">
                    {selectedPlan.duration_minutes} Minutes
                  </span>
                </div>

                {selectedPlan.slug === "in-office-consultation" && (
                  <div className="flex justify-between gap-4">
                    <span className="text-black">Location</span>
                    <span className="font-bold text-[#012269] text-right">
                      470 St Kilda Rd, Melbourne
                    </span>
                  </div>
                )}

                {selectedDate && (
                  <div className="flex justify-between">
                    <span className="text-black">Date</span>
                    <span className="font-bold text-[#012269]">
                      {format(selectedDate, "MMMM d, yyyy")}
                    </span>
                  </div>
                )}

                {selectedTime && (
                  <div className="flex justify-between">
                    <span className="text-black">Time (Melbourne)</span>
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

                <div className="pt-4 border-t border-gray-200 flex items-baseline justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-black">
                    Total (Incl. GST)
                  </span>
                  <span className="text-2xl font-extrabold text-[#012269]">
                    ${(selectedPlan.price_aud / 100).toFixed(2)} AUD
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-gray-200 flex items-center gap-3 text-xs text-black">
                <ShieldCheck className="w-5 h-5 text-[#E40229] shrink-0" />
                <span>
                  <strong className="text-[#012269]">MARN 2518961</strong> · Regulated advice under OMARA Code of Conduct.
                </span>
              </div>
            </div>

            <div className="card-glass border p-5 space-y-2 text-xs text-black">
              <p className="font-bold text-[#012269] uppercase tracking-wider flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#E40229]" /> Need Help Choosing?
              </p>
              <p className="leading-relaxed">
                Call our office on{" "}
                <a href="tel:+61435321219" className="font-bold text-[#012269] underline">
                  +61 435 321 219
                </a>{" "}
                or visit{" "}
                <Link href="/contact" className="font-bold text-[#E40229] underline">
                  Contact Us
                </Link>
                .
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
