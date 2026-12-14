import type { Metadata } from "next";
import "./seo-admin.css";

/** SEO Admin root: styles, noindex metadata. The (panel) group adds the gate and chrome. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { template: "%s | SEO Admin", default: "SEO Admin" },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default function SeoAdminRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="sa-root">{children}</div>;
}
