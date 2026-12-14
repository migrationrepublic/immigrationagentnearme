"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Admin bar + left menu (spec §6). Menus list every content type (Migration Republic adaptation). */

interface SubItem {
  label: string;
  href: string;
  external?: boolean;
}
interface MenuItem {
  label: string;
  icon: string;
  href: string;
  sub?: SubItem[];
  show?: boolean;
}

export interface ChromeProps {
  name: string;
  roles: string;
  siteName: string;
  postTypes: { id: string; plural: string }[];
  permissions: string[];
  children: ReactNode;
}

const initials = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "SA";

function splitHref(href: string): { path: string; postType: string | null } {
  const [path, query] = href.split("?");
  const pt = new URLSearchParams(query ?? "").get("post_type");
  return { path, postType: pt };
}

export function SeoAdminChrome({ name, roles, siteName, postTypes, permissions, children }: ChromeProps) {
  const pathname = usePathname() ?? "/seo-admin";
  const search = useSearchParams();
  const currentType = search?.get("post_type") || "post";
  const [open, setOpen] = useState(false);
  const can = (p: string) => permissions.includes(p);

  const menu = useMemo<MenuItem[]>(() => {
    const items: MenuItem[] = [{ label: "Dashboard", icon: "⌂", href: "/seo-admin" }];
    items.push({
      label: "Posts",
      icon: "✎",
      href: "/seo-admin/blog",
      sub: [
        { label: "All Posts", href: "/seo-admin/blog" },
        { label: "Add New", href: "/seo-admin/blog/new" },
        { label: "Categories", href: "/seo-admin/blog/categories" },
        { label: "Tags", href: "/seo-admin/blog/tags" },
        { label: "Authors", href: "/seo-admin/blog/authors" },
      ],
    });
    for (const t of postTypes.filter((t) => t.id !== "post")) {
      items.push({
        label: t.plural,
        icon: "▤",
        href: `/seo-admin/blog?post_type=${t.id}`,
        sub: [
          { label: `All ${t.plural}`, href: `/seo-admin/blog?post_type=${t.id}` },
          { label: "Add New", href: `/seo-admin/blog/new?post_type=${t.id}` },
        ],
      });
    }
    items.push({ label: "Media", icon: "▣", href: "/seo-admin/media" });
    items.push({
      label: "SEO",
      icon: "↗",
      href: "/seo-admin/seo/reports",
      show: can("seo.reports"),
      sub: [
        { label: "Reports", href: "/seo-admin/seo/reports" },
        { label: "Redirects", href: "/seo-admin/seo/redirects" },
        { label: "Robots.txt", href: "/seo-admin/seo/robots" },
        { label: "Sitemaps & Indexing", href: "/seo-admin/seo/indexing" },
        ...(can("gsc.connect") ? [{ label: "Integrations", href: "/seo-admin/seo/integrations" }] : []),
        ...(can("settings.seo_global") ? [{ label: "Settings", href: "/seo-admin/seo/settings" }] : []),
      ],
    });
    items.push({ label: "Users", icon: "☺", href: "/seo-admin/seo/users", show: can("users.manage"), sub: [{ label: "Users & Roles", href: "/seo-admin/seo/users" }] });
    items.push({
      label: "Tools",
      icon: "⚙",
      href: can("audit.read") ? "/seo-admin/seo/audit-log" : "/sitemap_index.xml",
      sub: [
        ...(can("audit.read") ? [{ label: "Audit Log", href: "/seo-admin/seo/audit-log" }] : []),
        { label: "XML Sitemap ↗", href: "/sitemap_index.xml", external: true },
      ],
    });
    return items.filter((i) => i.show !== false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postTypes, permissions]);

  // Active link: the longest internal href equal to the path or a prefix followed by "/" (spec §6).
  const active = useMemo(() => {
    let best: { href: string; len: number } | null = null;
    for (const item of menu) {
      for (const link of [{ href: item.href }, ...(item.sub ?? []).filter((s) => !s.external)]) {
        const { path, postType } = splitHref(link.href);
        const isBlog = path.startsWith("/seo-admin/blog");
        if (isBlog && (postType ?? "post") !== currentType && !/^\/seo-admin\/blog\/(categories|tags|authors)/.test(path)) continue;
        const hit = path === "/seo-admin" ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
        if (hit && (!best || path.length > best.len)) best = { href: link.href, len: path.length };
      }
    }
    return best?.href ?? null;
  }, [menu, pathname, currentType]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close the mobile drawer on navigation
    setOpen(false);
  }, [pathname, search]);

  return (
    <>
      <div className="sa-adminbar" role="navigation" aria-label="Toolbar">
        <button type="button" className="sa-hamburger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          ☰
        </button>
        <Link href="/seo-admin">
          <span className="sa-logo" aria-hidden="true">
            {initials(siteName)}
          </span>
          <span className="sa-hide-mobile">{siteName} SEO</span>
        </Link>
        <a href="/blog/" target="_blank" rel="noopener" className="sa-hide-mobile">
          View site
        </a>
        <Link href="/seo-admin/blog/new">＋ New</Link>
        <div className="sa-bar-right">
          <span className="sa-hide-mobile" title={roles} style={{ padding: "0 10px" }}>
            Howdy, {name}
          </span>
          <form method="post" action="/api/v1/auth/logout">
            <button type="submit">Log Out</button>
          </form>
        </div>
      </div>
      <div className="sa-shell">
        <div className={`sa-scrim${open ? " sa-open" : ""}`} onClick={() => setOpen(false)} />
        <nav className={`sa-menu${open ? " sa-open" : ""}`} aria-label="Main menu">
          <ul>
            {menu.map((item) => {
              const current = active === item.href || !!item.sub?.some((s) => s.href === active);
              return (
                <li key={item.label} className={current ? "sa-current" : undefined}>
                  <a href={item.href} aria-current={active === item.href && !item.sub ? "page" : undefined}>
                    <span className="sa-menu-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    {item.label}
                  </a>
                  {current && item.sub && (
                    <ul className="sa-submenu">
                      {item.sub.map((s) => (
                        <li key={s.href}>
                          <a href={s.href} aria-current={s.href === active ? "page" : undefined} {...(s.external ? { target: "_blank", rel: "noopener" } : {})}>
                            {s.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="sa-main">
          <div className="sa-wrap">{children}</div>
        </div>
      </div>
    </>
  );
}
