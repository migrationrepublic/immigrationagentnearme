import Image from "next/image";
import Link from "next/link";
import type { NewsItem } from "@/modules/cms/core/public-post";
import Carousel from "./Carousel";
import { sectionFonts } from "./fonts";
import "./home-sections.css";

/** WordPress homepage "Stay Informed / Latest Migration News": the 10 newest blog posts. */
export default function LatestNews({ posts }: { posts: NewsItem[] }) {
  if (!posts.length) return null;
  return (
    <section className={`mr-news ${sectionFonts}`} aria-labelledby="mr-news-title">
      <div className="mr-wrap">
        <Carousel
          label="post"
          head={
            <>
              <span className="mr-eyebrow mr-eyebrow-plain"><span className="mr-bullet" />Stay Informed</span>
              <h2 id="mr-news-title">Latest Migration News</h2>
            </>
          }
        >
          {posts.map((p) => (
            <article key={p.path} className="mr-news-card">
              <Link href={p.path} prefetch={false} className="mr-news-thumb" tabIndex={-1} aria-hidden="true">
                {p.featured && <Image src={p.featured.url} alt={p.featured.alt} width={p.featured.width ?? 1280} height={p.featured.height ?? 720} sizes="390px" />}
              </Link>
              {p.categories.length > 0 && <span className="mr-news-cat">{p.categories.join(", ")}</span>}
              <h3>
                <Link href={p.path} prefetch={false}>{p.title}</Link>
              </h3>
              {p.excerpt && <p className="mr-news-excerpt">{p.excerpt}</p>}
            </article>
          ))}
        </Carousel>
      </div>
    </section>
  );
}
