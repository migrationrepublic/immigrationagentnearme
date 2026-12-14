import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

interface FAQProps {
  cityName?: string;
  stateCode?: string;
  faqString?: string;
}

export default function FAQ({ cityName, stateCode, faqString }: FAQProps = {}) {
  let faqs = [
    {
      q: `Do I need a registered immigration agent in ${cityName || "Australia"}?`,
      a: "While it is not legally mandatory to use a migration agent, only MARA registered agents are authorised to charge for immigration advice. Using a registered agent helps ensure your application is complete and compliant.",
    },
    {
      q: `How do I find an immigration agent near me in ${cityName || "Australia"}?`,
      a: cityName
        ? `Migration Republic provides registered immigration agent services across ${cityName} and the broader ${stateCode || "region"}, both in-person and online via video consultation.`
        : "Migration Republic serves all major Australian cities including Sydney, Melbourne, Brisbane, Perth, Adelaide, Gold Coast, and Canberra via in-office and online video or phone consultations.",
    },
    {
      q: "How much does an immigration agent charge in Australia?",
      a: "Fees depend on the visa subclass and complexity of your matter. Migration Republic offers structured initial consultations and provides a clear fixed-fee quote prior to engagement.",
    },
    {
      q: "Can a migration agent help after a visa refusal?",
      a: "Yes. If your visa application has been refused, a registered migration agent can review the decision record, advise on merit review or appeal pathways, and prepare a compliant next step.",
    },
    {
      q: "What is the MARA registration number for Migration Republic?",
      a: "Migration Republic's MARA registration number is 2518961. You can verify this on the official OMARA public register at any time.",
    },
  ];

  if (faqString) {
    const blocks = faqString.split("\n\n").filter(Boolean);
    const parsedFaqs: { q: string; a: string }[] = [];

    blocks.forEach((block) => {
      const lines = block.split("\n").map((l) => l.trimStart());
      if (lines[0] && lines[0].startsWith("Q: ")) {
        const q = lines[0].replace("Q: ", "");
        const a = lines.slice(1).join(" ").replace("A: ", "").trim();
        parsedFaqs.push({ q, a });
      }
    });

    if (parsedFaqs.length > 0) {
      faqs = parsedFaqs;
    }
  }

  return (
    <section className="py-16 md:py-20 bg-white border-t border-[#012269]/15" id="faq">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-10 space-y-2.5">
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
            Common Questions
          </p>
          <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
            FREQUENTLY ASKED <span className="text-[#E40229]">QUESTIONS</span>
            {cityName ? ` — ${cityName.toUpperCase()}` : ""}
          </h2>
          <div className="flex items-center justify-center pt-1" aria-hidden="true">
            <span className="w-9 h-1 bg-[#E40229]" />
            <span className="w-9 h-1 bg-[#012269]" />
            <span className="w-9 h-1 bg-[#E40229]" />
          </div>
        </div>

        {/* Brand KEY POINTS style container with straddling top tab */}
        <div className="pt-4">
          <div className="relative card-glass border rounded-md pt-8 pb-4 px-6 sm:px-8">
            <div className="absolute -top-4 left-1/2 -translate-x-1/2">
              <span className="brand-tab-pill whitespace-nowrap">
                Key Answers
              </span>
            </div>

            <Accordion type="single" collapsible className="w-full divide-y divide-[#012269]/12">
              {faqs.map((faq, index) => (
                <AccordionItem key={index} value={`item-${index}`} className="border-none">
                  <AccordionTrigger className="group text-left text-base sm:text-lg font-bold text-[#012269] hover:text-[#E40229] hover:no-underline py-5 cursor-pointer">
                    <span className="flex items-center gap-3.5">
                      <span className="icon-navy-glass w-8 h-8 text-xs font-extrabold shrink-0">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span>{faq.q}</span>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="text-black text-sm sm:text-base leading-relaxed pb-5 pl-[46px]">
                    <span dangerouslySetInnerHTML={{ __html: faq.a }} />
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </div>
      </div>
    </section>
  );
}
