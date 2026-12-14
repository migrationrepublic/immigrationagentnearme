import Link from "next/link";
import { Check, ArrowRight } from "lucide-react";
import { getPlans } from "@/modules/crm/actions/booking";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";
import Breadcrumbs from "@/components/website/Breadcrumbs";
import { Plan } from "@/types";

export const metadata = {
  title: "Consultation Plans | Migration Republic",
  description: "Select a consultation plan to speak with our MARA registered migration agents.",
};

export const revalidate = 3600;

export default async function PricingPage() {
  const plans = await getPlans();

  const displayPlans: Plan[] =
    plans.length > 0
      ? plans
      : [
          {
            id: "1",
            slug: "phone-consultation",
            name: "Phone Consultation",
            price_aud: 11500,
            duration_minutes: 30,
          },
          {
            id: "2",
            slug: "online-video-consultation",
            name: "Online Video Consultation",
            price_aud: 17500,
            duration_minutes: 30,
          },
          {
            id: "3",
            slug: "in-office-consultation",
            name: "In-Office Consultation",
            price_aud: 34500,
            duration_minutes: 30,
          },
        ];

  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />
      <main className="flex-grow py-14 md:py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="mb-6">
            <Breadcrumbs slug="pricing" />
          </div>
          <div className="max-w-3xl mb-12">
            <p className="text-xs font-bold uppercase tracking-widest text-[#E40229] mb-2">
              Consultation Plans
            </p>
            <h1 className="text-3xl md:text-5xl font-extrabold text-[#012269] mb-4 tracking-tight">
              Choose Your Consultation Plan
            </h1>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {displayPlans.map((plan, index) => {
              const isPopular = index === 1;

              return (
                <div
                  key={plan.id}
                  className={`card-glass p-7 flex flex-col justify-between ${
                    isPopular ? "border-2 border-[#012269]" : "border"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#E40229]">
                        {isPopular ? "Most Popular" : `${plan.duration_minutes} Minutes`}
                      </span>
                      <span className="text-xs font-bold text-[#012269]">
                        {plan.duration_minutes} min
                      </span>
                    </div>

                    <h2 className="text-2xl font-bold text-[#012269] mb-3">
                      {plan.name}
                    </h2>

                    <div className="pb-5 mb-5 border-b border-gray-200">
                      <span className="text-3xl font-extrabold text-[#012269]">
                        ${(plan.price_aud / 100).toFixed(2)}
                      </span>
                      <span className="text-xs font-bold text-black ml-1.5">
                        AUD (Incl. GST)
                      </span>
                    </div>

                    <ul className="space-y-3 mb-8 text-sm text-black">
                      <li className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#E40229] shrink-0 mt-0.5" />
                        <span>Dedicated MARA registered agent</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#E40229] shrink-0 mt-0.5" />
                        <span>Comprehensive eligibility assessment</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#E40229] shrink-0 mt-0.5" />
                        <span>Actionable migration strategy</span>
                      </li>
                    </ul>
                  </div>

                  <Link
                    href={`/book/${plan.slug || plan.id}`}
                    className={`w-full inline-flex items-center justify-center gap-2 py-3 px-5 text-sm ${
                      isPopular
                        ? "btn-red-glass"
                        : "btn-navy-glass"
                    }`}
                  >
                    Continue <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
