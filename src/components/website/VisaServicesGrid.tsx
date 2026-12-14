import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { VISA_SUBCLASSES } from "@/config/links";

export default function VisaServicesGrid() {
  return (
    <section className="py-16 md:py-20 bg-white border-t border-[#012269]/15">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
              Visa Directory
            </p>
            <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
              SPECIALIST AUSTRALIAN <span className="text-[#E40229]">VISA PATHWAYS</span>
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
            All Visa Subclasses <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-5 gap-y-7 pt-3">
          {VISA_SUBCLASSES.map((visa, index) => (
            <a
              key={index}
              href={visa.url}
              target="_blank"
              rel="noopener noreferrer"
              className="card-glass group relative border rounded-md pt-7 pb-5 px-5 hover:border-[#012269] transition-all flex flex-col justify-between"
            >
              <div className="absolute -top-3 left-4">
                <span className="bg-[#012269] group-hover:bg-[#E40229] text-white text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-sm transition-colors">
                  Pathway {String(index + 1).padStart(2, "0")}
                </span>
              </div>

              <div>
                <h3 className="text-lg font-extrabold text-[#012269] mb-1.5 group-hover:text-[#E40229] transition-colors">
                  {visa.name}
                </h3>
                <p className="text-sm text-black leading-relaxed">
                  {visa.description}
                </p>
              </div>

              <div className="mt-5 pt-3 border-t border-[#012269]/12 flex items-center justify-between text-xs font-bold text-[#012269] group-hover:text-[#E40229]">
                <span>Read Guide</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
