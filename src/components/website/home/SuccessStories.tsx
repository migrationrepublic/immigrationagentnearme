import Image from "next/image";
import Link from "next/link";
import Carousel from "./Carousel";
import { STORIES, upload } from "./data";
import { sectionFonts } from "./fonts";
import "./home-sections.css";

/** WordPress homepage "Real Outcomes / Success Stories" carousel. */
export default function SuccessStories() {
  return (
    <section className={`mr-stories ${sectionFonts}`} aria-labelledby="mr-stories-title">
      <div className="mr-wrap">
        <Carousel
          label="story"
          head={
            <>
              <span className="mr-eyebrow"><span className="mr-bullet" />Real Outcomes</span>
              <h2 id="mr-stories-title">Success Stories</h2>
            </>
          }
        >
          {STORIES.map((s) => (
            <article key={s.href} className="mr-story-card">
              <div className="mr-story-thumb">
                <Image src={upload(s.img)} alt={s.title} width={s.width} height={s.height} sizes="360px" />
              </div>
              <div className="mr-story-body">
                <span className="mr-pathway">{s.tag}</span>
                <h3>{s.title}</h3>
                <blockquote className="mr-story-quote">{s.quote}</blockquote>
                <p className="mr-story-text">{s.text}</p>
                <div className="mr-story-footer">
                  <span className="mr-badge">{s.badge}</span>
                  <Link className="mr-go" href={s.href} prefetch={false}>
                    Read full story
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </Carousel>
      </div>
    </section>
  );
}
