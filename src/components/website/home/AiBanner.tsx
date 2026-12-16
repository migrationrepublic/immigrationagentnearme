import Image from "next/image";
import Link from "next/link";
import AiTools from "./AiTools";
import { ROUND_LOGO } from "./data";
import { sectionFonts } from "./fonts";
import "./home-sections.css";

/** WordPress homepage banner: "Best Australian Migration & Visa Expert" + Learn about us with AI. */
export default function AiBanner() {
  return (
    <section className={`mr-ai-section ${sectionFonts}`}>
      <div className="mr-wrap">
        <div className="mr-ai-banner">
          <div className="mr-ai-content">
            <div className="mr-ai-left">
              <h2 className="mr-ai-title">Best Australian Migration &amp; Visa Expert</h2>
              <p className="mr-ai-subtitle">Expert guidance for Employer sponsorship, skilled migration, partner visas and more.</p>
              <div className="mr-ai-ctas">
                <Link className="mr-btn-primary" href="/book-consultation">Book a Consultation</Link>
                <Link className="mr-btn-secondary" href="/contact/">Contact Us</Link>
              </div>
            </div>
            <div className="mr-ai-right">
              <div className="mr-ai-brand">
                <Image className="mr-ai-logo" src={ROUND_LOGO.src} alt="Migration Republic Logo" width={120} height={120} sizes="120px" />
                <span className="mr-ai-label">Learn About Migration Republic With AI</span>
              </div>
              <AiTools className="mr-ai-grid" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
