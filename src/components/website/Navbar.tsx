"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Calendar, ChevronDown, ChevronRight, Menu, X } from "lucide-react";
import { MAIN_NAV, type NavItem } from "@/config/navigation";

/** Same path, ignoring the trailing slash (/about and /about/ are one page). */
const samePath = (a: string | null | undefined, b: string) => !!a && a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

/** The item's own page, or any page in its sub-menus, is the current page. */
function isActive(item: NavItem, pathname: string | null): boolean {
  if (item.href && item.href !== "/" && samePath(pathname, item.href)) return true;
  return (item.children ?? []).some((c) => isActive(c, pathname));
}

const topClass = (active: boolean) =>
  `inline-flex items-center gap-1 text-sm font-semibold transition-colors py-1 border-b-2 cursor-pointer ${
    active ? "text-[#E40229] border-[#E40229]" : "text-[#012269] border-transparent hover:text-[#E40229]"
  }`;

const rowClass = "flex items-center justify-between gap-3 px-3 py-2 text-sm font-medium text-black rounded-sm transition-colors hover:text-[#012269] hover:bg-gray-50";

/** A sub-menu row: a link, or a heading with its own fly-out (WordPress "#" items). */
function DesktopRow({ item }: { item: NavItem }) {
  if (!item.children?.length) {
    return item.href ? (
      <Link href={item.href} className={rowClass}>
        {item.label}
      </Link>
    ) : (
      <span className={rowClass}>{item.label}</span>
    );
  }
  return (
    <div className="relative group/sub">
      {item.href ? (
        <Link href={item.href} className={rowClass}>
          {item.label} <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </Link>
      ) : (
        <button type="button" className={`${rowClass} w-full text-left cursor-pointer`} aria-haspopup="true">
          {item.label} <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </button>
      )}
      <div className="absolute left-full top-0 pl-2 opacity-0 invisible group-hover/sub:opacity-100 group-hover/sub:visible group-focus-within/sub:opacity-100 group-focus-within/sub:visible transition-opacity duration-150 z-10">
        <div className="bg-white border border-gray-200 rounded-md shadow-md p-2 w-64">
          {item.children.map((c) => (
            <DesktopRow key={c.label} item={c} />
          ))}
        </div>
      </div>
    </div>
  );
}

function DesktopItem({ item, pathname }: { item: NavItem; pathname: string | null }) {
  const active = isActive(item, pathname);
  const label = (
    <>
      {item.label}
      {item.children?.length ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /> : null}
    </>
  );
  const trigger = item.href ? (
    <Link href={item.href} className={topClass(active)}>
      {label}
    </Link>
  ) : (
    <button type="button" className={topClass(active)} aria-haspopup="true">
      {label}
    </button>
  );
  if (!item.children?.length) return trigger;
  return (
    <div className="relative group/top">
      {trigger}
      <div className="absolute top-full left-0 pt-3 opacity-0 invisible group-hover/top:opacity-100 group-hover/top:visible group-focus-within/top:opacity-100 group-focus-within/top:visible transition-opacity duration-150">
        <div className="bg-white border border-gray-200 rounded-md shadow-md p-2 w-64">
          {item.children.map((c) => (
            <DesktopRow key={c.label} item={c} />
          ))}
        </div>
      </div>
    </div>
  );
}

function MobileItem({ item, depth, open, toggle, close, id }: { item: NavItem; depth: number; open: Set<string>; toggle: (id: string) => void; close: () => void; id: string }) {
  const text = depth === 0 ? "font-semibold text-base text-[#012269]" : "font-medium text-sm text-black";
  if (!item.children?.length) {
    return item.href ? (
      <Link href={item.href} onClick={close} className={`block py-2 ${text} hover:text-[#E40229]`}>
        {item.label}
      </Link>
    ) : (
      <span className={`block py-2 ${text}`}>{item.label}</span>
    );
  }
  const isOpen = open.has(id);
  return (
    <div className={depth === 0 ? "py-1" : ""}>
      <div className="flex items-center justify-between">
        {item.href ? (
          <Link href={item.href} onClick={close} className={`py-2 ${text} hover:text-[#E40229]`}>
            {item.label}
          </Link>
        ) : (
          <button type="button" onClick={() => toggle(id)} className={`py-2 ${text} text-left cursor-pointer flex-grow`}>
            {item.label}
          </button>
        )}
        <button type="button" onClick={() => toggle(id)} className="p-2 text-[#012269] cursor-pointer" aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Open"} ${item.label}`}>
          <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>
      </div>
      {isOpen && (
        <div className="pl-3 pb-1 flex flex-col">
          {item.children.map((c) => (
            <MobileItem key={c.label} item={c} depth={depth + 1} open={open} toggle={toggle} close={close} id={`${id}/${c.label}`} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const close = () => setIsMobileMenuOpen(false);

  return (
    <header className="sticky top-0 w-full z-50 bg-white/95 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-6">
        <Link href="/" className="flex items-center gap-3 shrink-0">
          <Image src="/images/logobgre.png" alt="Migration Republic" width={140} height={56} className="h-14 w-auto object-contain" priority />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-5 xl:gap-7" aria-label="Main navigation">
          {MAIN_NAV.map((item) => (
            <DesktopItem key={item.label} item={item} pathname={pathname} />
          ))}
        </nav>

        {/* Right CTA & Mobile Trigger */}
        <div className="flex items-center gap-3">
          <Link href="/book-consultation" className="btn-red-glass inline-flex items-center gap-2 text-xs sm:text-sm px-4 sm:px-5 py-2.5 whitespace-nowrap">
            <Calendar className="w-4 h-4 shrink-0" />
            <span>Book Consultation</span>
          </Link>

          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="lg:hidden p-2 btn-outline-glass cursor-pointer"
            aria-label="Toggle navigation menu"
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-gray-200 max-h-[82vh] overflow-y-auto">
          <nav className="max-w-7xl mx-auto px-4 py-4 flex flex-col divide-y divide-gray-200" aria-label="Main navigation">
            {MAIN_NAV.map((item) => (
              <MobileItem key={item.label} item={item} depth={0} open={open} toggle={toggle} close={close} id={item.label} />
            ))}
            <div className="pt-4 pb-2">
              <Link href="/book-consultation" onClick={close} className="btn-red-glass inline-flex items-center justify-center gap-2 w-full text-center py-3">
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Book Consultation</span>
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
