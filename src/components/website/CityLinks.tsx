import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { cities } from "@/modules/cms/legacy/data/cities";

export default function CityLinks() {
  return (
    <section className="py-20 md:py-24 bg-white border-t border-gray-200" id="locations">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <div className="flex items-center gap-3 mb-2">
            <span className="w-6 h-[2px] bg-[#E40229]" aria-hidden="true" />
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E40229]">
              Australia-Wide Coverage
            </p>
          </div>
          <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
            Immigration Agents Across Major Australian Cities
          </h2>
          <p className="text-base text-black mt-3 leading-relaxed">
            Select your city to explore local state nomination insights and migration support.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 border-t border-l border-gray-200 mb-10">
          {cities.map((city) => (
            <Link
              key={city.slug}
              href={`/${city.slug}`}
              className="group p-6 border-r border-b border-gray-200 bg-white hover:border-[#012269] transition-colors flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#E40229]" />
                    <h3 className="text-xl font-bold text-[#012269] group-hover:text-[#E40229] transition-colors">
                      {city.name}
                    </h3>
                  </div>
                  <span className="text-xs font-bold text-[#E40229]">{city.state}</span>
                </div>
                <p className="text-sm text-black mb-4">
                  Serving {city.suburbs.slice(0, 4).join(", ")} and surrounding suburbs.
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#012269] group-hover:text-[#E40229]">
                <span>View {city.name} Guide</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Link>
          ))}
        </div>

        <div className="border-t-2 border-t-[#012269] border-x border-b border-gray-200 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 bg-white">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#E40229] mb-1">
              Remote & Regional Applicants
            </p>
            <h3 className="text-xl font-bold text-[#012269]">
              Outside a major city or applying from overseas?
            </h3>
            <p className="text-sm text-black mt-1">
              All consultations are available by phone or online video anywhere in Australia and worldwide.
            </p>
          </div>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 bg-[#E40229] hover:bg-[#c20223] text-white font-semibold px-6 py-3 rounded-sm text-sm transition-colors shrink-0"
          >
            Contact Us <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
