import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Migration Republic | Registered Immigration Agents",
  description:
    "MARA registered immigration agents serving all of Australia. Book your consultation today.",
  icons: {
    icon: [
      {
        url: "/favicon_io/favicon-32x32.png",
        sizes: "32x32",
        type: "image/png",
      },
      {
        url: "/favicon_io/favicon-16x16.png",
        sizes: "16x16",
        type: "image/png",
      },
    ],
    apple: "/favicon_io/apple-touch-icon.png",
  },
  manifest: "/favicon_io/site.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <body className={`${inter.className} ${inter.variable} min-h-screen flex flex-col`} suppressHydrationWarning>
        {/* Root layout is shared by every area (website, /admin, /seo-admin,
            /sign). Area-specific UI (chatbot, session recording) lives in the
            area's own route-group layout, e.g. app/(website)/layout.tsx. */}
        <main className="flex-grow">{children}</main>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
