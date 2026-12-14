import Link from "next/link";
import { Shield, BookOpen, Clock, FileCheck, Landmark, Star, Handshake, ArrowRight } from "lucide-react";

interface WhyChooseUsProps {
  cityName?: string;
}

export default function WhyChooseUs({ cityName }: WhyChooseUsProps = {}) {
  return (
    <section className="py-20 md:py-24 bg-white border-t border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        {/* What is MARA */}
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5">
            <div className="flex items-center gap-3 mb-2">
              <span className="w-6 h-[2px] bg-[#E40229]" aria-hidden="true" />
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E40229]">
                OMARA Regulation
              </p>
            </div>
            <h2 className="text-3xl font-extrabold text-[#012269] tracking-[-0.025em]">
              What Is a MARA Registered Immigration Agent?
            </h2>
          </div>
          <div className="lg:col-span-7 space-y-4 text-black text-base leading-[1.75]">
            <p>
              A <strong>MARA registered migration agent</strong> is formally authorised by the Australian Government to provide immigration advice and assistance. Registered agents meet strict educational requirements, pass professional assessments, and complete ongoing legal development.
            </p>
            <div className="border-l-2 border-[#E40229] pl-4 py-1">
              <p>
                Migration Republic holds MARA registration number <strong>2518961</strong>, verifiable on the{" "}
                <a
                  href="https://www.mara.gov.au/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#012269] font-semibold underline hover:text-[#E40229]"
                >
                  OMARA public register
                </a>
                .
              </p>
            </div>
          </div>
        </div>

        {/* 6 Reasons Grid */}
        <div>
          <div className="mb-8">
            <div className="flex items-center gap-3 mb-2">
              <span className="w-6 h-[2px] bg-[#E40229]" aria-hidden="true" />
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E40229]">
                Why Representation Matters
              </p>
            </div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-[#012269] tracking-[-0.025em]">
              Why Choose a Registered Agent {cityName ? `in ${cityName}` : "Near You"}
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 border-t border-l border-gray-200">
            <FeatureCard
              icon={<Landmark className="w-5 h-5" />}
              title="Legal Authorisation"
              desc="Only MARA registered agents can legally charge for migration advice in Australia."
            />
            <FeatureCard
              icon={<BookOpen className="w-5 h-5" />}
              title="Current Policy Knowledge"
              desc="Immigration rules and occupation lists change frequently; we monitor every update."
            />
            <FeatureCard
              icon={<Star className="w-5 h-5" />}
              title="Stronger Applications"
              desc="Complete, well-evidenced submissions significantly reduce refusal and delay risk."
            />
            <FeatureCard
              icon={<FileCheck className="w-5 h-5" />}
              title="Submissions & Statements"
              desc="Structured legal submissions and genuine-criteria statements tailored to your case."
            />
            <FeatureCard
              icon={<Clock className="w-5 h-5" />}
              title="End-to-End Management"
              desc="From eligibility assessment and document review through to lodgement and grant."
            />
            <FeatureCard
              icon={<Handshake className="w-5 h-5" />}
              title="Employer Coordination"
              desc="Full coordination between sponsoring businesses and visa applicants for 482, 186, and 494 visas."
            />
          </div>
        </div>

        {/* Practice Standards Box (Replaces AI Office Photo) */}
        <div className="border-t-2 border-t-[#012269] border-x border-b border-gray-200 p-6 sm:p-10 bg-white grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-5">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E40229]">
              Migration Republic Standards
            </p>
            <h2 className="text-2xl md:text-3xl font-extrabold text-[#012269] tracking-[-0.025em]">
              Why Clients Choose Migration Republic {cityName ? `in ${cityName}` : ""}
            </h2>
            <ul className="space-y-3 text-sm sm:text-base text-black">
              {[
                "MARN 2518961 — Registered and compliant with OMARA standards",
                "Transparent fixed-fee quotes provided upfront before engagement",
                "Dedicated case management across skilled, employer, partner, and student visas",
                "In-office Melbourne appointments plus Australia-wide video & phone consultations",
                "Direct communication and prompt Departmental response handling",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-3">
                  <Shield className="w-4 h-4 text-[#E40229] shrink-0 mt-1" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-gray-200 pt-6 lg:pt-0 lg:pl-8 space-y-4">
            <p className="text-xs font-bold uppercase tracking-widest text-[#E40229]">
              Melbourne & Australia-Wide
            </p>
            <p className="text-2xl font-extrabold text-[#012269]">
              30-Minute Case Consultations
            </p>
            <p className="text-sm text-black leading-relaxed">
              Speak directly with a registered agent by phone, video, or in-office at 470 St Kilda Rd, Melbourne.
            </p>
            <Link
              href="/book-consultation"
              className="inline-flex items-center justify-center gap-2 w-full bg-[#E40229] hover:bg-[#c20223] text-white font-semibold px-6 py-3.5 rounded-sm text-sm transition-colors"
            >
              Book Consultation <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function FeatureCard({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="p-6 border-r border-b border-gray-200 bg-white">
      <div className="icon-navy-glass w-9 h-9 mb-4">
        {icon}
      </div>
      <h3 className="text-lg font-bold text-[#012269] mb-2">{title}</h3>
      <p className="text-sm text-black leading-relaxed">{desc}</p>
    </div>
  );
}
