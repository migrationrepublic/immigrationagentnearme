import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";
import Breadcrumbs from "@/components/website/Breadcrumbs";
import ContactForm from "@/components/website/ContactForm";

export const metadata: Metadata = {
  title: "Contact Us | Migration Republic — MARA Registered Migration Agents",
  description:
    "Contact Migration Republic in Melbourne or online Australia-wide. Call +61 435 321 219, email info@migrationrepublic.com.au, or submit an enquiry.",
  alternates: {
    canonical: "https://immigrationagentnearme.com/contact",
  },
};

export default function ContactPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />
      <main className="flex-grow">
        {/* Header */}
        <section className="bg-white border-b border-gray-200 pt-10 pb-14 md:pt-12 md:pb-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-6">
              <Breadcrumbs slug="contact" />
            </div>
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229] mb-2">
              Get In Touch
            </p>
            <h1 className="text-4xl sm:text-5xl font-extrabold text-[#012269] tracking-[-0.03em] leading-[1.08] max-w-3xl">
              CONTACT OUR <span className="text-[#E40229]">MARA REGISTERED</span> MIGRATION AGENTS
            </h1>
            <div className="flex items-center mt-4" aria-hidden="true">
              <span className="w-10 h-1 bg-[#E40229]" />
              <span className="w-10 h-1 bg-[#012269]" />
              <span className="w-10 h-1 bg-[#E40229]" />
            </div>
          </div>
        </section>

        {/* Contact Grid */}
        <section className="py-16 md:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-start">
              {/* Left Column: Direct Details */}
              <div className="lg:col-span-5 space-y-6 pt-4">
                <div className="relative card-glass border rounded-md pt-8 pb-6 px-6 sm:px-7 space-y-5">
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                    <span className="brand-tab-pill whitespace-nowrap">
                      Direct Contact Details
                    </span>
                  </div>
                  <div>
                    <h2 className="text-2xl font-extrabold text-[#012269]">
                      Melbourne & Australia-Wide
                    </h2>
                  </div>

                  <div className="space-y-4 pt-4 border-t border-[#012269]/12 text-sm text-black">
                    <div className="flex items-start gap-3.5">
                      <div className="icon-navy-glass w-9 h-9 shrink-0">
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div className="pl-3 border-l border-[#012269]/20">
                        <p className="font-bold text-[#012269]">Office Address</p>
                        <p>470 St Kilda Road, Melbourne, VIC 3004, Australia</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <div className="icon-navy-glass w-9 h-9 shrink-0">
                        <Phone className="w-4 h-4" />
                      </div>
                      <div className="pl-3 border-l border-[#012269]/20">
                        <p className="font-bold text-[#012269]">Telephone</p>
                        <a
                          href="tel:+61435321219"
                          className="text-black hover:text-[#E40229] font-medium"
                        >
                          +61 435 321 219
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <div className="icon-navy-glass w-9 h-9 shrink-0">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div className="pl-3 border-l border-[#012269]/20">
                        <p className="font-bold text-[#012269]">Email</p>
                        <a
                          href="mailto:info@migrationrepublic.com.au"
                          className="text-black hover:text-[#E40229] font-medium break-all"
                        >
                          info@migrationrepublic.com.au
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <div className="icon-navy-glass w-9 h-9 shrink-0">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="pl-3 border-l border-[#012269]/20">
                        <p className="font-bold text-[#012269]">Consultation Hours</p>
                        <p>Monday – Saturday, 9:00 AM – 5:00 PM (Melbourne AEST/AEDT)</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5">
                      <div className="icon-navy-glass w-9 h-9 shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div className="pl-3 border-l border-[#012269]/20">
                        <p className="font-bold text-[#012269]">OMARA Registration</p>
                        <p>MARN 2518961 · Migration Republic</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Consultation Box */}
                <div className="card-glass border-t-2 border-t-[#E40229] border-x border-b p-6 sm:p-7 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#E40229]">
                    Scheduled Advice Session
                  </p>
                  <h3 className="text-xl font-bold text-[#012269]">
                    Prefer to Book a Dedicated Time Slot?
                  </h3>
                  <p className="text-sm text-black leading-relaxed">
                    Choose a Phone, Online Video, or In-Office consultation and select an available Melbourne time slot directly online.
                  </p>
                  <Link
                    href="/book-consultation"
                    className="btn-navy-glass inline-flex items-center gap-2 px-5 py-3 text-sm"
                  >
                    Go to Book Consultation <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              {/* Right Column: Lead Form */}
              <div className="lg:col-span-7">
                <ContactForm />
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
