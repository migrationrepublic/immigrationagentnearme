import Image from "next/image";
import Link from "next/link";
import AiTools from "./home/AiTools";
import { BADGES, CONTACT, FOOTER_BOTTOM_LINKS, FOOTER_COLUMNS, ROUND_LOGO, SOCIALS } from "./home/data";
import "./home/home-sections.css";

/** Site footer, as on migrationrepublic.com.au (WordPress footer, Elementor template 1800). */
export default function Footer() {
  const linkCls = "text-white hover:text-white/75 transition-colors";
  return (
    <footer className="bg-[#012269] text-white font-sans">
      <div className="max-w-[1290px] mx-auto px-[10px]">
        {/* Logo · contact · AI */}
        <div className="flex flex-wrap items-center justify-between gap-8 py-10 border-b border-[#E4E4E433]">
          <div className="flex flex-wrap items-center gap-10 lg:gap-[148px]">
            <Link href="/" aria-label="Migration Republic home">
              <Image src={ROUND_LOGO.src} alt="Migration Republic logo" width={106} height={106} sizes="106px" className="w-[106px] h-auto" />
            </Link>
            <div className="space-y-2 text-sm leading-6">
              <p>Suggestions? We&rsquo;re here to listen.</p>
              <p className="font-semibold">
                <a href={`mailto:${CONTACT.email}`} className={linkCls}>{CONTACT.email}</a>
              </p>
              <p className="font-semibold">
                <a href={`tel:${CONTACT.tel}`} className={linkCls}>{CONTACT.phone}</a>
              </p>
              <ul className="flex gap-3 pt-2">
                {SOCIALS.map((s) => (
                  <li key={s.name}>
                    <a href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.name} className="grid place-items-center w-[34px] h-[34px] rounded-full bg-white/80 text-[#012269] hover:bg-white transition-colors">
                      <svg viewBox={s.viewBox} width="16" height="16" fill="currentColor" aria-hidden="true"><path d={s.d} /></svg>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mr-footer-ai">
            <p className="text-[15px] font-medium mb-3">Learn About Migration Republic With AI</p>
            <AiTools className="mr-footer-ai-grid" />
          </div>
        </div>

        {/* MARA + link columns */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[0.9fr_1.25fr_1fr_1.1fr_1fr_1.15fr] gap-8 py-8 border-b border-[#E4E4E433]">
          <div>
            <h2 className="text-base font-semibold leading-6 mb-3 text-white">MARA Registration</h2>
            <p className="text-sm leading-6 mb-3">MARN: {CONTACT.marn}</p>
            <div className="space-y-2.5">
              {BADGES.map((b) => (
                // eslint-disable-next-line @next/next/no-img-element -- WordPress upload, not yet in the media bucket
                <img key={b.src} src={b.src} alt={b.alt} width={100} height={92} loading="lazy" className="w-[100px] h-[92px] rounded-[9px] object-cover" />
              ))}
            </div>
          </div>
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h2 className="text-base font-semibold leading-6 mb-3 text-white">{col.title}</h2>
              <ul className="space-y-[5px] text-sm leading-6">
                {col.links.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} prefetch={false} className={linkCls}>{label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom links + copyright */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-[30px] pb-[30px] text-xs leading-[15px]">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {FOOTER_BOTTOM_LINKS.map(([label, href]) => (
              <li key={label}>
                {href.startsWith("http") ? (
                  <a href={href} target="_blank" rel="noopener noreferrer" className={linkCls}>{label}</a>
                ) : (
                  <Link href={href} prefetch={false} className={linkCls}>{label}</Link>
                )}
              </li>
            ))}
          </ul>
          <p>Copyright &copy; {new Date().getFullYear()} Migration Republic. All rights reserved.</p>
        </div>
      </div>

      <div className="bg-[#EBEBEB] py-2 text-center">
        <a href="https://bshsolutions.net" target="_blank" rel="noopener" className="text-[#0170B9] text-base font-medium tracking-wide hover:underline">
          Powered By BSH Solutions
        </a>
      </div>
    </footer>
  );
}
