import type { Metadata } from "next";
import { getPlans } from "@/modules/crm/actions/booking";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";
import Breadcrumbs from "@/components/website/Breadcrumbs";
import ConsultationBookingClient from "@/components/website/booking/ConsultationBookingClient";
import { Plan } from "@/types";

export const metadata: Metadata = {
  title: "Book Consultation | Migration Republic — MARA Registered Agents",
  description:
    "Book a phone, online video, or Melbourne in-office consultation with a MARA-registered Australian migration agent (MARN 2518961).",
  alternates: {
    canonical: "https://immigrationagentnearme.com/book-consultation",
  },
};

export const revalidate = 3600;

const FALLBACK_PLANS: Plan[] = [
  {
    id: "phone-consultation",
    slug: "phone-consultation",
    name: "Phone Consultation",
    price_aud: 11500,
    duration_minutes: 30,
  },
  {
    id: "online-video-consultation",
    slug: "online-video-consultation",
    name: "Online Video Consultation",
    price_aud: 17500,
    duration_minutes: 30,
  },
  {
    id: "in-office-consultation",
    slug: "in-office-consultation",
    name: "In-Office Consultation",
    price_aud: 34500,
    duration_minutes: 30,
  },
];

export default async function BookConsultationPage() {
  const plans = await getPlans();
  const displayPlans: Plan[] = plans.length > 0 ? plans : FALLBACK_PLANS;

  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />
      <main className="flex-grow">
        <section className="bg-white border-b border-gray-200 pt-10 pb-14 md:pt-12 md:pb-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-6">
              <Breadcrumbs slug="book-consultation" />
            </div>
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229] mb-2">
              Book Consultation
            </p>
            <h1 className="text-4xl sm:text-5xl font-extrabold text-[#012269] tracking-[-0.03em] leading-[1.08] max-w-3xl">
              SCHEDULE A <span className="text-[#E40229]">CONSULTATION</span> WITH A MARA AGENT
            </h1>
            <div className="flex items-center mt-4" aria-hidden="true">
              <span className="w-10 h-1 bg-[#E40229]" />
              <span className="w-10 h-1 bg-[#012269]" />
              <span className="w-10 h-1 bg-[#E40229]" />
            </div>
          </div>
        </section>

        <section className="py-16 md:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <ConsultationBookingClient plans={displayPlans} />
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
