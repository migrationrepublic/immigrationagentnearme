import { ToolSeoContent } from "@/components/tools/shared/tool-seo-content";
import { toolMetadata } from "@/modules/immigration-tools/seo-data";

export const metadata = {
  ...toolMetadata("study-visa-finder"),
  // Parameterised URLs are canonicalised to the base route by metadata.alternates
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ToolSeoContent slug="study-visa-finder">{children}</ToolSeoContent>;
}
