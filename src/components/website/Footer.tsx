import Link from "next/link";
import Image from "next/image";
import { ShieldCheck, Phone, Mail, MapPin, Globe } from "lucide-react";
import { cities } from "@/modules/cms/legacy/data/cities";

export default function Footer() {
  return (
    <footer className="bg-white border-t-2 border-[#012269] text-black">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-gray-200">
          {/* Brand Column */}
          <div className="lg:col-span-2 space-y-4">
            <Link href="/" className="inline-block">
              <Image
                src="/images/logobgre.png"
                alt="Migration Republic"
                width={150}
                height={60}
                className="h-14 w-auto object-contain"
              />
            </Link>
            <p className="text-sm text-black leading-relaxed max-w-sm">
              MARA-registered Australian migration agents providing regulated visa advice,
              eligibility assessments, and full application representation across Australia
              and worldwide.
            </p>
            <div className="card-glass inline-flex items-center gap-2 border px-3.5 py-2 rounded-sm text-xs font-bold text-[#012269]">
              <ShieldCheck className="w-4 h-4 text-[#E40229]" />
              <span>OMARA Registered · MARN 2518961</span>
            </div>
          </div>

          {/* Primary Pages */}
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#E40229] mb-4">
              Practice
            </p>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link href="/" className="text-black hover:text-[#E40229] transition-colors font-medium">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/about" className="text-black hover:text-[#E40229] transition-colors font-medium">
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/tools" className="text-black hover:text-[#E40229] transition-colors font-medium">
                  Migration Tools
                </Link>
              </li>
              <li>
                <Link href="/visas" className="text-black hover:text-[#E40229] transition-colors font-medium">
                  Australian Visas
                </Link>
              </li>
              <li>
                <Link href="/blog" className="text-black hover:text-[#E40229] transition-colors font-medium">
                  Blog & Updates
                </Link>
              </li>
              <li>
                <Link href="/contact" className="text-black hover:text-[#E40229] transition-colors font-medium">
                  Contact Us
                </Link>
              </li>
              <li>
                <Link href="/book-consultation" className="text-[#E40229] hover:underline font-bold">
                  Book Consultation
                </Link>
              </li>
            </ul>
          </div>

          {/* Cities */}
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#E40229] mb-4">
              Locations
            </p>
            <ul className="space-y-2.5 text-sm">
              {cities.map((city) => (
                <li key={city.slug}>
                  <Link
                    href={`/${city.slug}`}
                    className="text-black hover:text-[#E40229] transition-colors font-medium"
                  >
                    {city.name}, {city.state}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact & Verification */}
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#E40229] mb-4">
              Melbourne Office
            </p>
            <ul className="space-y-3 text-sm text-black">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#012269] shrink-0 mt-0.5" />
                <span>470 St Kilda Road, Melbourne, VIC 3004</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#012269] shrink-0" />
                <a href="tel:+61435321219" className="hover:text-[#E40229] font-medium">
                  +61 435 321 219
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#012269] shrink-0" />
                <a
                  href="mailto:info@migrationrepublic.com.au"
                  className="hover:text-[#E40229] font-medium break-all"
                >
                  info@migrationrepublic.com.au
                </a>
              </li>
            </ul>

            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#E40229] mt-6 mb-2">
              Official Links
            </p>
            <ul className="space-y-2 text-xs">
              <li>
                <a
                  href="https://www.mara.gov.au/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#012269] hover:text-[#E40229] underline underline-offset-2"
                >
                  Verify Agent on OMARA Register
                </a>
              </li>
              <li>
                <a
                  href="https://immi.homeaffairs.gov.au/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#012269] hover:text-[#E40229] underline underline-offset-2"
                >
                  Department of Home Affairs
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Copyright Row */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-black">
          <p>
            © {new Date().getFullYear()} Migration Republic · Registered Migration Agents (MARN 2518961).
          </p>
          <div className="flex items-center gap-6">
            <Link
              href="/privacy-policy/"
              className="hover:text-[#E40229] transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms-conditions/"
              className="hover:text-[#E40229] transition-colors"
            >
              Terms & Conditions
            </Link>
          </div>
        </div>
      </div>

      {/* Signature Migration Republic Navy Contact Bar (from Instagram posts) */}
      <div className="bg-[#012269] text-white py-3 px-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-4 sm:gap-8 text-xs font-semibold">
          <a href="tel:+61435321219" className="inline-flex items-center gap-2 hover:text-white/80">
            <span className="icon-outline-glass w-6 h-6 rounded-full">
              <Phone className="w-3 h-3" />
            </span>
            +61 435 321 219
          </a>
          <span className="text-white/30 hidden sm:inline">|</span>
          <a
            href="mailto:info@migrationrepublic.com.au"
            className="inline-flex items-center gap-2 hover:text-white/80"
          >
            <span className="icon-outline-glass w-6 h-6 rounded-full">
              <Mail className="w-3 h-3" />
            </span>
            info@migrationrepublic.com.au
          </a>
          <span className="text-white/30 hidden sm:inline">|</span>
          <Link
            href="/"
            className="inline-flex items-center gap-2 hover:text-white/80"
          >
            <span className="icon-outline-glass w-6 h-6 rounded-full">
              <Globe className="w-3 h-3" />
            </span>
            migrationrepublic.com.au
          </Link>
        </div>
      </div>
    </footer>
  );
}
