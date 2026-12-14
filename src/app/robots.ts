import type { MetadataRoute } from "next";
import { SITE_NOINDEX } from "@/config/site";

export default function robots(): MetadataRoute.Robots {
  // Test / audit deployment (SITE_NOINDEX=1): nothing may be crawled.
  if (SITE_NOINDEX) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: "https://immigrationagentnearme.com/sitemap.xml",
  };
}
