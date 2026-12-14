import Link from "next/link";
import type { Metadata } from "next";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";

export const metadata: Metadata = {
  title: "Page Not Found | Migration Republic",
  robots: { index: false, follow: true },
};

/** Site-wide 404 (status stays 404). Replaces Next.js's unstyled default page. */
export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-gray-900">
      <Navbar />
      <main className="flex-grow flex items-center justify-center px-4 py-24">
        <div className="max-w-xl text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-[#E40229]">Error 404</p>
          <h1 className="mt-3 text-3xl md:text-4xl font-bold text-[#012269]">This page could not be found</h1>
          <p className="mt-4 text-gray-600">The page you are looking for may have moved or no longer exists.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/" className="rounded-md bg-[#012269] px-5 py-3 text-sm font-semibold text-white hover:opacity-90">
              Go to homepage
            </Link>
            <Link href="/book-consultation" className="rounded-md bg-[#E40229] px-5 py-3 text-sm font-semibold text-white hover:opacity-90">
              Book Consultation
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
