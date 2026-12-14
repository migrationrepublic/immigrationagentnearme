import Link from "next/link";
import { Calendar } from "lucide-react";

export default function FloatingCTA() {
  return (
    <div className="fixed bottom-24 right-6 z-40">
      <Link
        href="/book-consultation"
        className="btn-red-glass inline-flex items-center gap-2 text-xs sm:text-sm px-4 py-3"
        aria-label="Book Consultation"
      >
        <Calendar className="w-4 h-4" />
        <span className="hidden sm:inline">Book Consultation</span>
      </Link>
    </div>
  );
}
