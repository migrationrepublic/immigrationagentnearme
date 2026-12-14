import ChatBot from "@/components/chatbot/ChatBot";
import ClarityInit from "@/components/shared/ClarityInit";

/**
 * Layout for the public website only (route group — adds nothing to URLs).
 *
 * The AI chatbot and Microsoft Clarity session recording belong here, not in
 * the root layout, so they never load on /admin (CRM data), /seo-admin, or
 * /sign/[token] (clients' private documents).
 */
export default function WebsiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ChatBot />
      <ClarityInit />
    </>
  );
}
