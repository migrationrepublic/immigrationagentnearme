import Link from "next/link";
import { ArrowRight, ExternalLink, ShieldCheck, Users2 } from "lucide-react";

const PRACTICE_SPECIFICATIONS = [
  { label: "Registration", value: "OMARA MARN 2518961" },
  { label: "Melbourne Office", value: "470 St Kilda Road, Melbourne VIC 3004" },
  { label: "Consultations", value: "Phone, Online Video & In-Office" },
  { label: "Fee Structure", value: "Transparent Written Fixed-Fee Quotes" },
  { label: "Coverage", value: "Sydney, Melbourne, Brisbane, Perth, Adelaide, Canberra & Global" },
];

export default function PartnerSection() {
  return (
    <section className="py-20 md:py-24 bg-white border-t border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          {/* Left Narrative */}
          <div className="lg:col-span-6 space-y-6">
            <div className="flex items-center gap-3">
              <span className="w-7 h-[2px] bg-[#E40229]" aria-hidden="true" />
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E40229]">
                Registered Migration Practice
              </p>
            </div>

            <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
              About Migration Republic
            </h2>

            <p className="text-base text-black leading-[1.75]">
              Immigration Agent Near Me is operated by Migration Republic, a MARA-registered
              Australian immigration practice headquartered in Melbourne and advising clients
              across every Australian state and territory as well as offshore applicants.
            </p>

            <div className="grid sm:grid-cols-2 gap-6 pt-2">
              <div className="border-t-2 border-[#012269] pt-4">
                <ShieldCheck className="w-5 h-5 text-[#E40229] mb-2.5" />
                <h3 className="text-base font-bold text-[#012269] mb-1">
                  MARN 2518961
                </h3>
                <p className="text-sm text-black leading-relaxed">
                  Regulated under the Migration Agents Code of Conduct for your legal protection.
                </p>
              </div>
              <div className="border-t-2 border-[#012269] pt-4">
                <Users2 className="w-5 h-5 text-[#E40229] mb-2.5" />
                <h3 className="text-base font-bold text-[#012269] mb-1">
                  Structured Case Care
                </h3>
                <p className="text-sm text-black leading-relaxed">
                  Written fixed-fee agreements and end-to-end Department of Home Affairs handling.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/about"
                className="inline-flex items-center gap-2 bg-[#012269] hover:bg-[#011a52] text-white font-semibold px-6 py-3.5 rounded-sm text-sm transition-colors"
              >
                About Our Practice <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 bg-white border border-[#012269] text-[#012269] hover:bg-[#012269] hover:text-white font-semibold px-6 py-3.5 rounded-sm text-sm transition-colors"
              >
                Contact Our Team
              </Link>
            </div>
          </div>

          {/* Right Practice Dossier Table (Replaces AI Office Photo) */}
          <div className="lg:col-span-6">
            <div className="border-t-2 border-t-[#012269] border-x border-b border-gray-200 bg-white">
              <div className="px-6 py-5 border-b border-gray-200 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#E40229]">
                    Practice Credentials
                  </p>
                  <p className="text-lg font-extrabold text-[#012269] mt-0.5">
                    Migration Republic Dossier
                  </p>
                </div>
                <a
                  href="https://www.mara.gov.au/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#012269] hover:text-[#E40229] underline underline-offset-4"
                >
                  OMARA Register <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <dl className="divide-y divide-gray-200">
                {PRACTICE_SPECIFICATIONS.map((row) => (
                  <div
                    key={row.label}
                    className="px-6 py-4 grid sm:grid-cols-12 gap-1 sm:gap-4 items-baseline"
                  >
                    <dt className="sm:col-span-4 text-xs font-bold uppercase tracking-wider text-[#E40229]">
                      {row.label}
                    </dt>
                    <dd className="sm:col-span-8 text-sm font-semibold text-[#012269]">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
