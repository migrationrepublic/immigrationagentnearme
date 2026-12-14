/**
 * Main navigation: the WordPress site's menu (migrationrepublic.com.au, read
 * 2026-12-13), same items, order and pages. Links are site-relative, so they
 * work on any origin; the tools point to this site's own /tools/ pages and
 * "Contact Us" to the hard-coded contact page. Items without href are headings
 * that only open their sub-menu (WordPress "#" items).
 */
export interface NavItem {
  label: string;
  href?: string;
  children?: NavItem[];
}

export const MAIN_NAV: NavItem[] = [
  { label: "Visas", children: [
      { label: "Employer Sponsored", children: [
          { label: "Subclass 482 Visa", href: "/subclass-482-visa-australia/" },
          { label: "Subclass 186 Visa", href: "/subclass-186-visa-australia/" },
          { label: "Subclass 494 Visa", href: "/subclass-494-visa-australia/" },
          { label: "Subclass 187 Visa", href: "/visa-subclass-187-australia/" },
        ] },
      { label: "Skill Visa", children: [
          { label: "Subclass 189 Visa", href: "/subclass-189-visa/" },
          { label: "Subclass 887 Visa", href: "/visa-subclass-887-skilled-regional-visa-australia/" },
          { label: "Subclass 190 Visa", href: "/subclass-190-visa/" },
          { label: "Subclass 191 Visa", href: "/visa-subclass-191-australia/" },
          { label: "Subclass 489 Visa", href: "/subclass-489-visa/" },
          { label: "Subclass 491 Visa", href: "/visa-subclass-491-australia/" },
        ] },
      { label: "Temporary Protection Visas", children: [
          { label: "Subclass 785 Visa", href: "/visa-subclass-785-australia/" },
          { label: "Subclass 790 Visa", href: "/visa-subclass-790-australia/" },
        ] },
      { label: "Student Visa", children: [
          { label: "Subclass 590 Visa", href: "/subclass-590-visa/" },
          { label: "Subclass 500 Visa", href: "/subclass-500-visa/" },
        ] },
      { label: "Partner Visa", children: [
          { label: "Subclass 820/801 Visa", href: "/subclass-820-801-visa-australia/" },
          { label: "Subclass 300 Visa", href: "/subclass-300-visa-australia/" },
          { label: "Subclass 309/100 Visa", href: "/subclass-309-100-visa-australia/" },
        ] },
      { label: "Visitor Visa", children: [
          { label: "Subclass 600 Visa", href: "/subclass-600-visa/" },
          { label: "Subclass 771 Visa", href: "/visa-subclass-771/" },
          { label: "Subclass 602 Visa", href: "/visa-subclass-602/" },
          { label: "Subclass 651 Visa (eVisitor)", href: "/subclass-651-visa-evisitor-visa-australia/" },
        ] },
      { label: "Global Talent Visa", children: [
          { label: "Subclass 858 Visa", href: "/visa-subclass-858-australia/" },
        ] },
      { label: "Resident Return Visa", children: [
          { label: "Subclass 155 Visa", href: "/visa-subclass-155-australia/" },
          { label: "Subclass 157 Visa", href: "/visa-subclass-157-australia/" },
        ] },
      { label: "Resolution Visas", children: [
          { label: "Subclass 851 Visa", href: "/visa-subclass-851-australia/" },
        ] },
      { label: "Business & Investment Visas", children: [
          { label: "Subclass 188 Visa", href: "/subclass-188-visa/" },
          { label: "Subclass 888 Visa", href: "/subclass-888-visa/" },
        ] },
      { label: "Parent Visa", children: [
          { label: "Subclass 870 Visa", href: "/subclass-870-visa/" },
          { label: "Subclass 804 Visa", href: "/subclass-804-visa-aged-parent-visa-australia/" },
          { label: "Subclass 884 Visa", href: "/subclass-884-visa/" },
          { label: "Subclass 173 Visa", href: "/subclass-173-visa/" },
          { label: "Subclass 864 Visa", href: "/subclass-864-visa/" },
          { label: "Subclass 143 Visa", href: "/subclass-143-visa-contributory-parent-permanent-visa-australia/" },
          { label: "Subclass 103 Visa", href: "/parent-visa-subclass-103-australia/" },
        ] },
      { label: "Refugee Visa", children: [
          { label: "Subclass 200 Visa", href: "/visa-subclass-200-refugee-visa-australia/" },
          { label: "Subclass 201 Visa", href: "/visa-subclass-201-australia/" },
          { label: "Subclass 202 Visa", href: "/visa-subclass-202-australia/" },
          { label: "Subclass 203 Visa", href: "/subclass-203-visa-australia/" },
          { label: "Subclass 204 Visa", href: "/subclass-204-visa-australia/" },
        ] },
      { label: "Protection Visas", children: [
          { label: "Subclass 866 Visa", href: "/visa-subclass-866-australia/" },
        ] },
      { label: "Bridging Visa", children: [
          { label: "Subclass 010 Visa", href: "/bridging-visa-a-subclass-010-australia/" },
          { label: "Subclass 020 Visa", href: "/bridging-visa-b-subclass-020-australia/" },
          { label: "Subclass 030 Visa", href: "/bridging-visa-c-subclass-030-australia/" },
          { label: "Subclass 040 and 041 Visa", href: "/bridging-visa-d-subclass-040-and-041-australia/" },
          { label: "Subclass 050 Visa", href: "/bridging-visa-e-subclass-050-australia/" },
          { label: "Subclass 060 Visa", href: "/bridging-visa-f-subclass-060-australia/" },
        ] },
      { label: "Temporary Work Visa", children: [
          { label: "Subclass 408 Visa", href: "/subclass-408-visa/" },
          { label: "Subclass 403 Visa", href: "/subclass-403-visa-australia/" },
          { label: "Subclass 407 Visa", href: "/subclass-407-visa/" },
          { label: "Subclass 400 Visa", href: "/subclass-400-visa/" },
          { label: "Subclass 485 Visa", href: "/subclass-485-visa/" },
        ] },
      { label: "Working Holiday Maker", children: [
          { label: "Subclass 462 Visa", href: "/visa-subclass-462/" },
          { label: "Subclass 417 Visa", href: "/visa-subclass-417/" },
        ] },
    ] },
  { label: "Skilled Occupation", href: "/skilled-occupation-list-australia/", children: [
      { label: "Core Skills Occupation List (CSOL)", href: "/core-skills-occupation-list-csol/" },
    ] },
  { label: "Appeal & Review", href: "/appeal-review/", children: [
      { label: "Visa Cancellations Australia", href: "/visa-cancellations-australia/" },
      { label: "Federal Circuit Court", href: "/federal-circuit-court/" },
      { label: "Section 48", href: "/section-48/" },
      { label: "ART Fees", href: "/aat-fees/" },
      { label: "Visa Refusal Appeal Australia", href: "/visa-refusal-appeal-australia/" },
      { label: "ART Review", href: "/aat-review/" },
      { label: "Re-Entry Ban and Exclusion Period", href: "/re-entry-ban-and-exclusion-period/" },
      { label: "Notice of Intention to Consider Cancellation", href: "/notice-of-intention-to-consider-cancellation/" },
      { label: "Schedule 3 Criteria", href: "/schedule-3-criteria/" },
    ] },
  { label: "Tools", href: "/immigration-tools-and-calculators/", children: [
      { label: "PR Points Calculator", href: "/tools/pr-calculator" },
      { label: "Visa Selection Quiz", href: "/tools/visa-quiz" },
      { label: "Sponsorship Cost Estimator", href: "/tools/sponsorship-cost-estimator" },
      { label: "Eligibility Checker", href: "/tools/eligibility-checker" },
      { label: "Subclass 482 Visa Eligibility Checker", href: "/tools/subclass-482-checker" },
      { label: "Business Sponsor Eligibility Quick-Check", href: "/tools/business-sponsor-checker" },
      { label: "Applicant Cost Estimator", href: "/tools/applicant-cost-calculator" },
    ] },
  { label: "Insights", children: [
      { label: "Success Stories", href: "/successstories/" },
      { label: "Visa Solutions", href: "/visa-solutions/" },
      { label: "Blog", href: "/blog/" },
    ] },
  { label: "Contact Us", href: "/contact" },
];
