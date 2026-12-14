import type { NextConfig } from "next";

// SEO Admin media lives in the Supabase Storage bucket "seo-media".
const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  // WordPress URLs end in "/" (/{slug}/). Next.js must not strip it (that would
  // redirect every URL Google knows); src/proxy.ts adds it where it belongs
  // instead, so hard-coded pages, the API and webhooks keep their URLs.
  skipTrailingSlashRedirect: true,
  // IndexNow key file: /{32 hex}.txt → the key route (only that exact shape matches).
  // SITE_NOINDEX=1 (test / audit deployments): no page of this deployment may be indexed.
  async headers() {
    if (!/^(1|true|yes)$/i.test(process.env.SITE_NOINDEX ?? "")) return [];
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  async rewrites() {
    return [{ source: "/:key([a-f0-9]{32}).txt", destination: "/api/v1/indexnow-key/:key" }];
  },
  images: {
    remotePatterns: [
      ...(supabaseHost
        ? [{ protocol: "https" as const, hostname: supabaseHost, port: "", pathname: "/storage/v1/object/public/**" }]
        : []),
      {
        protocol: "https",
        hostname: "lightyellow-dogfish-784027.hostingersite.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "migrationrepublic.com.au",
        port: "",
        pathname: "/**",
      },
    ],
    // allowedDevOrigins: ["192.168.100.7"],
  },
};

export default nextConfig;

