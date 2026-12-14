import { ToolSeoContent } from "@/components/tools/shared/tool-seo-content";
import { toolMetadata } from "@/modules/immigration-tools/seo-data";

export const metadata = toolMetadata("applicant-cost-calculator");

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ToolSeoContent slug="applicant-cost-calculator">{children}</ToolSeoContent>;
}
