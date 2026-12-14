import Link from "next/link";
import Image from "next/image";
import { WPPost, getFeaturedImage } from "@/modules/cms/legacy/wordpress-client";
import { Calendar, ArrowRight } from "lucide-react";

interface BlogCardProps {
  post: WPPost;
}

export default function BlogCard({ post }: BlogCardProps) {
  const featuredImage = getFeaturedImage(post);
  const formattedDate = new Date(post.date).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <Link
      href={`/blog/${post.slug}`}
      className="card-glass group border hover:border-[#012269] transition-all flex flex-col h-full"
    >
      {featuredImage ? (
        <div className="relative h-52 w-full overflow-hidden border-b border-gray-200">
          <Image
            src={featuredImage}
            alt={post.title.rendered}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover"
          />
        </div>
      ) : (
        <div className="px-6 py-5 border-b border-gray-200 border-t-2 border-t-[#012269] bg-white flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#E40229]">
            Migration Brief
          </span>
          <span className="text-xs font-bold text-[#012269]">MARN 2518961</span>
        </div>
      )}

      <div className="p-6 flex flex-col flex-grow">
        <div className="flex items-center gap-2 text-xs font-bold text-[#E40229] mb-3">
          <Calendar className="w-3.5 h-3.5" />
          <span>{formattedDate}</span>
        </div>

        <h3
          className="text-xl font-bold text-[#012269] mb-3 line-clamp-2 leading-snug group-hover:text-[#E40229] transition-colors"
          dangerouslySetInnerHTML={{ __html: post.title.rendered }}
        />

        <div
          className="text-black text-sm line-clamp-3 mb-5 flex-grow leading-relaxed"
          dangerouslySetInnerHTML={{ __html: post.excerpt.rendered }}
        />

        <div className="pt-4 border-t border-gray-200 flex items-center justify-between text-xs font-bold text-[#012269] group-hover:text-[#E40229]">
          <span>Read Article</span>
          <ArrowRight className="w-4 h-4" />
        </div>
      </div>
    </Link>
  );
}
