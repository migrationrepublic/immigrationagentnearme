import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, ExternalLink, ShieldCheck, Scale, FileText, Globe } from "lucide-react";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";
import Breadcrumbs from "@/components/website/Breadcrumbs";

export const metadata: Metadata = {
  title: "About Migration Republic | MARA Registered Migration Agents (MARN 2518961)",
  description:
    "Learn about Migration Republic — MARA-registered Australian migration agents (MARN 2518961) serving individuals, families, and employers across Australia.",
  alternates: {
    canonical: "https://immigrationagentnearme.com/about",
  },
};

const PRACTICE_PILLARS = [
  {
    icon: ShieldCheck,
    subtitle: "OMARA Regulated",
    title: "Licensed Legal Representation",
    description:
      "Migration Republic operates under MARN 2518961. Every matter is supervised by a registered migration agent bound by the OMARA Code of Conduct.",
  },
  {
    icon: FileText,
    subtitle: "Transparent Pricing",
    title: "Clear Fixed-Fee Engagements",
    description:
      "Before lodging any application, we outline statutory Home Affairs charges, skills assessment fees, and our fixed professional fee in writing.",
  },
  {
    icon: Scale,
    subtitle: "Thorough Preparation",
    title: "Decision-Ready Submissions",
    description:
      "We prepare structured legal submissions, verify evidentiary checklists, and address legislative criteria prior to Department lodgement.",
  },
  {
    icon: Globe,
    subtitle: "Australia-Wide & Global",
    title: "Melbourne Office & Online Service",
    description:
      "Meet in person at 470 St Kilda Road, Melbourne, or consult via video and phone from Sydney, Brisbane, Perth, Adelaide, Canberra, or overseas.",
  },
];

const HOW_WE_WORK = [
  {
    number: "01",
    title: "Eligibility & Pathway Assessment",
    detail:
      "We evaluate your occupation, work history, English proficiency, visa conditions, and family ties against current Australian migration legislation.",
  },
  {
    number: "02",
    title: "Written Strategy & Fee Agreement",
    detail:
      "You receive a clear roadmap covering timelines, state nomination or employer sponsorship steps, and an itemised fixed-fee quote.",
  },
  {
    number: "03",
    title: "Document Audit & Preparation",
    detail:
      "Your agent reviews every reference, qualification, financial record, and statutory declaration to eliminate avoidable errors or omissions.",
  },
  {
    number: "04",
    title: "Lodgement & Departmental Follow-Up",
    detail:
      "We act as your authorised representative before the Department of Home Affairs, managing all requests for further information until decision.",
  },
];

const PRACTICE_AREAS = [
  {
    area: "Skilled Migration",
    visas: "Subclasses 189, 190 & 491",
    summary: "Skills assessments, state & territory nominations, and SkillSelect EOI management.",
  },
  {
    area: "Employer Sponsorship",
    visas: "Subclasses 482, 186 & 494",
    summary: "Standard Business Sponsorships, Labour Market Testing, nominations, and PR transitions.",
  },
  {
    area: "Partner & Family Visas",
    visas: "Subclasses 820/801, 309/100 & 300",
    summary: "Relationship evidence structuring, sponsorship approvals, and parent visa guidance.",
  },
  {
    area: "Student & Graduate Pathways",
    visas: "Subclasses 500, 485 & 407",
    summary: "Genuine Student statements, post-study work transitions, and occupational training visas.",
  },
  {
    area: "Appeals & Complex Matters",
    visas: "ART Reviews, Waivers & PIC 4020",
    summary: "Merit review submissions, character or health waivers, and visa cancellation responses.",
  },
  {
    area: "Australian Citizenship",
    visas: "Conferral & Descent",
    summary: "Residence requirement calculations, character clearances, and citizenship applications.",
  },
];

const PRACTICE_PROFILE = [
  { label: "Legal Entity", value: "Migration Republic" },
  { label: "MARN Number", value: "2518961 (OMARA Registered)" },
  { label: "Head Office", value: "470 St Kilda Road, Melbourne VIC 3004" },
  { label: "Telephone", value: "+61 435 321 219" },
  { label: "Email", value: "info@migrationrepublic.com.au" },
  { label: "Service Coverage", value: "All Australian States & Offshore Clients" },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />
      <main className="flex-grow">
        {/* Page Header */}
        <section className="bg-white border-b border-gray-200 pt-10 pb-14 md:pt-12 md:pb-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-6">
              <Breadcrumbs slug="about" />
            </div>

            <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-7 space-y-5">
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
                  About Migration Republic
                </p>
                <h1 className="text-4xl sm:text-5xl font-extrabold text-[#012269] tracking-[-0.03em] leading-[1.08]">
                  MARA REGISTERED <span className="text-[#E40229]">AUSTRALIAN</span> MIGRATION PRACTICE
                </h1>
                <div className="flex items-center" aria-hidden="true">
                  <span className="w-10 h-1 bg-[#E40229]" />
                  <span className="w-10 h-1 bg-[#012269]" />
                  <span className="w-10 h-1 bg-[#E40229]" />
                </div>

                <div className="flex flex-wrap gap-3.5 pt-2">
                  <Link
                    href="/book-consultation"
                    className="btn-red-glass inline-flex items-center gap-2 px-7 py-3.5 text-sm"
                  >
                    Book Consultation <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    href="/contact"
                    className="btn-outline-glass inline-flex items-center gap-2 px-7 py-3.5 text-sm"
                  >
                    Contact Our Office
                  </Link>
                </div>
              </div>

              {/* Practice Credentials Ledger */}
              <div className="lg:col-span-5 pt-4">
                <div className="relative card-glass border rounded-md pt-7 pb-2">
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                    <span className="brand-tab-pill whitespace-nowrap">
                      Practice Register
                    </span>
                  </div>
                  <div className="px-6 py-3 border-b border-[#012269]/12 flex items-center justify-between">
                    <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#012269]">
                      Verified Credentials
                    </p>
                    <a
                      href="https://www.mara.gov.au/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#E40229] hover:text-[#012269] underline underline-offset-4"
                    >
                      Verify MARN <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <dl className="divide-y divide-[#012269]/12">
                    {PRACTICE_PROFILE.map((row) => (
                      <div key={row.label} className="px-6 py-3.5 flex justify-between gap-4 text-sm">
                        <dt className="text-xs font-bold uppercase tracking-wider text-[#E40229] shrink-0">
                          {row.label}
                        </dt>
                        <dd className="font-semibold text-[#012269] text-right">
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

        {/* Practice Standards */}
        <section className="py-16 md:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-10 space-y-2.5">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
                Our Standards
              </p>
              <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
                How We Advise & Represent Clients
              </h2>
              <div className="flex items-center pt-1" aria-hidden="true">
                <span className="w-9 h-1 bg-[#E40229]" />
                <span className="w-9 h-1 bg-[#012269]" />
                <span className="w-9 h-1 bg-[#E40229]" />
              </div>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
              {PRACTICE_PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="card-glass border rounded-md p-6 sm:p-7 space-y-3"
                  >
                    <div className="icon-navy-glass w-10 h-10">
                      <Icon className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#E40229] pt-1">
                      {item.subtitle}
                    </p>
                    <h3 className="text-lg font-extrabold text-[#012269]">{item.title}</h3>
                    <p className="text-sm text-black leading-relaxed">{item.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Core Practice Areas */}
        <section className="py-16 md:py-20 bg-white border-t border-gray-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
                  Areas of Practice
                </p>
                <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
                  Australian Visa Categories We Handle
                </h2>
                <div className="flex items-center pt-1" aria-hidden="true">
                  <span className="w-9 h-1 bg-[#E40229]" />
                  <span className="w-9 h-1 bg-[#012269]" />
                  <span className="w-9 h-1 bg-[#E40229]" />
                </div>
              </div>
              <Link
                href="/visas"
                className="btn-outline-glass inline-flex items-center gap-2 px-5 py-2.5 text-sm self-start md:self-auto"
              >
                Explore Visa Subclasses <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="card-glass grid md:grid-cols-2 lg:grid-cols-3 border-t border-l rounded-md overflow-hidden">
              {PRACTICE_AREAS.map((item) => (
                <div
                  key={item.area}
                  className="border-r border-b border-[#012269]/15 p-6 sm:p-7 bg-white/80 space-y-2"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-[#E40229]">
                    {item.visas}
                  </p>
                  <h3 className="text-xl font-bold text-[#012269]">{item.area}</h3>
                  <p className="text-sm text-black leading-relaxed">{item.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Client Engagement Process */}
        <section className="py-16 md:py-20 bg-white border-t border-gray-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-10 space-y-2.5">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
                Working With Us
              </p>
              <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
                Four Stages From Consultation to Decision
              </h2>
              <div className="flex items-center pt-1" aria-hidden="true">
                <span className="w-9 h-1 bg-[#E40229]" />
                <span className="w-9 h-1 bg-[#012269]" />
                <span className="w-9 h-1 bg-[#E40229]" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {HOW_WE_WORK.map((step) => (
                <div key={step.number} className="border-t-2 border-[#012269] pt-5 space-y-2.5">
                  <p className="text-sm font-extrabold text-[#E40229] tabular-nums">{step.number}</p>
                  <h3 className="text-lg font-bold text-[#012269]">{step.title}</h3>
                  <p className="text-sm text-black leading-relaxed">{step.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Compliance & Credentials Box */}
        <section className="py-16 md:py-20 bg-white border-t border-gray-200">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="card-glass border-t-2 border-t-[#E40229] border-x border-b rounded-md p-8 md:p-10 grid md:grid-cols-12 gap-8 items-center">
              <div className="md:col-span-8 space-y-3">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E40229]">
                  Consumer Protection & Verification
                </p>
                <h2 className="text-2xl md:text-3xl font-extrabold text-[#012269] tracking-[-0.025em]">
                  Verify Our MARA Registration (MARN 2518961)
                </h2>
                <p className="text-sm sm:text-base text-black leading-relaxed">
                  Under Australian law, anyone giving paid immigration assistance must be registered with the Office of the Migration Agents Registration Authority (OMARA). You can verify our registration and review the official Code of Conduct at any time.
                </p>
                <ul className="space-y-1.5 pt-1 text-sm text-black">
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#E40229]" />
                    <span>Regulated fee transparency & client account protections</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#E40229]" />
                    <span>Direct accountability under the Migration Agents Code of Conduct</span>
                  </li>
                </ul>
              </div>
              <div className="md:col-span-4 flex flex-col gap-3">
                <Link
                  href="/book-consultation"
                  className="btn-red-glass inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm"
                >
                  Book Consultation <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/tools"
                  className="btn-outline-glass inline-flex items-center justify-center px-6 py-3.5 text-sm"
                >
                  Use Free Tools
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
