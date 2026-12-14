import Link from "next/link";
import {
  Briefcase,
  Users,
  GraduationCap,
  ArrowRight,
  Plane,
  Landmark,
  Scale,
  Heart,
  School,
} from "lucide-react";

interface ServicesProps {
  content?: string;
}

const ICON_MAP: Record<string, React.ReactNode> = {
  "Skilled Migration": <Plane className="w-5 h-5" />,
  "Partner & Family": <Heart className="w-5 h-5" />,
  "Employer Sponsored": <Briefcase className="w-5 h-5" />,
  "Student Visas": <School className="w-5 h-5" />,
  "Parent Visas": <Users className="w-5 h-5" />,
  "Training & Graduate": <GraduationCap className="w-5 h-5" />,
  "Citizenship Assistance": <Landmark className="w-5 h-5" />,
  "Appeals & Complex": <Scale className="w-5 h-5" />,
};

interface ServiceItem {
  title: string;
  desc: string;
  icon: React.ReactNode;
}

export default function Services({ content }: ServicesProps) {
  let services: ServiceItem[] = [];

  if (content) {
    if (content.includes("H3: ")) {
      const blocks = content.split("H3: ").slice(1);
      services = blocks.map((block) => {
        const lines = block.split("\n");
        const title = lines[0].trim();
        const desc = lines.slice(1).join(" ").trim();
        const key = Object.keys(ICON_MAP).find((k) => title.includes(k)) || title;

        return {
          title,
          desc,
          icon: ICON_MAP[key] || <Plane className="w-5 h-5" />,
        };
      });
    } else {
      const lines = content.split("\n").filter((l) => l.trim().startsWith("- "));
      services = lines.map((line) => {
        const parts = line.trim().substring(2).split(": ");
        const title = parts[0];
        const desc = parts.slice(1).join(": ");
        const key = Object.keys(ICON_MAP).find((k) => title.includes(k)) || title;

        return {
          title,
          desc,
          icon: ICON_MAP[key] || <Plane className="w-5 h-5" />,
        };
      });
    }
  }

  return (
    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
      {services.map((service, index) => (
        <Link
          key={index}
          href="/visas"
          className="card-glass group border rounded-md p-6 sm:p-7 hover:border-[#012269] transition-all flex flex-col justify-between relative"
        >
          <div>
            <div className="flex items-center justify-between mb-5 pb-4 border-b border-[#012269]/12">
              <div className="icon-navy-glass w-10 h-10">
                {service.icon}
              </div>
              <span className="border border-[#012269]/25 text-[#012269] text-xs font-extrabold px-2.5 py-1 rounded-sm tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
            </div>

            <h3 className="text-lg font-extrabold text-[#012269] mb-2 group-hover:text-[#E40229] transition-colors">
              {service.title}
            </h3>

            <p className="text-sm text-black leading-relaxed">
              {service.desc}
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-gray-200 flex items-center justify-between text-xs font-bold text-[#012269] group-hover:text-[#E40229]">
            <span>View Subclasses</span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </Link>
      ))}
    </div>
  );
}
