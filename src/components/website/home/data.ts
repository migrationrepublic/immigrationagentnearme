/**
 * Content of the WordPress homepage sections rebuilt here (Success Stories,
 * AI banner) and of the WordPress footer, copied from migrationrepublic.com.au.
 * Images are the WordPress uploads already imported into the CMS media bucket.
 */

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");

/** An imported WordPress upload (path after /wp-content/uploads/) in the CMS media bucket. */
export const upload = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/seo-media/wp-content/uploads/${path}`;

/** Round Migration Republic logo (AI banner + footer). */
export const ROUND_LOGO = { src: upload("2026/08/MIgrationRepubliclogo.webp"), width: 1200, height: 1184 };

export type Story = { img: string; width: number; height: number; tag: string; title: string; quote: string; text: string; badge: string; href: string };

export const STORIES: Story[] = [
  {
    img: "2026/06/SBS-APPROVAL-Story.jpg.webp", width: 1080, height: 1920,
    tag: "Self-Sponsorship Pathway",
    title: "Walter's Story",
    quote: "\"His sponsor went into liquidation one month after approval. The business he built became the pathway forward.\"",
    text: "For 14 years, Walter held one temporary visa after another with no clear road to permanent residency. In 2021 he started his own business, and it eventually led to a Subclass 482 sponsorship offer — only for the sponsoring company to collapse a month after approval. We identified a pathway few business owners realise exists: self-sponsorship through his own company. Today, Walter holds an approved 482 visa sponsored by the very business he built.",
    badge: "482 → 186 PR",
    href: "/walters-story-from-14-years-of-uncertainty-to-self-sponsorship-success/",
  },
  {
    img: "2026/06/WhatsApp-Image-2026-06-19-at-6.21.09-PM.webp", width: 1080, height: 1350,
    tag: "Temporary Graduate Visa (Subclass 485)",
    title: "Muhammad's Story",
    quote: "\"From Year 10 Certificate to Temporary Graduate Visa Success.\"",
    text: "Muhammad arrived in Australia on a visitor visa with a Year 10 certificate. We guided him towards the automotive industry, enrolling him in a Certificate III, Certificate IV, and Diploma of Automotive. After securing a subclass 500 Student Visa and successfully completing his studies, Muhammad has now been granted a Subclass 485 Temporary Graduate Visa.",
    badge: "485 Graduate",
    href: "/muhammads-story-temporary-graduate-visa-subclass-485/",
  },
  {
    img: "2026/06/WhatsApp-Image-2026-06-19-at-5.52.13-PM.webp", width: 1080, height: 1350,
    tag: "Student Visa (Subclass 500)",
    title: "Ali's Story",
    quote: "\"He Didn't Just Want a Visa. He Wanted a Future.\"",
    text: "Ali chose growth over familiarity and decided to apply for a student visa to move to Australia. The subclass 500 student visa process requires careful selection of course, institution, and structured genuine student intention documentation. We built a complete, honest application tailored to his profile. On 08 May 2026, the Department of Home Affairs granted Ali his Subclass 500 Student Visa.",
    badge: "500 Student",
    href: "/alis-story-student-visa-subclass-500/",
  },
  {
    img: "2026/06/tasneemstory.webp", width: 527, height: 561,
    tag: "Visitor Visa (Subclass 600)",
    title: "Tasneem's Story",
    quote: "\"She wanted to sit in the same room as her family. To cook for them. To hold her grandchildren.\"",
    text: "Tasneem had one wish: to sit in the same room as her family and hold her grandchildren. However, the visitor visa process for sponsored family applications from Pakistan can be difficult. We structured her application around her genuine ties to Pakistan and her sponsor in Australia. On 20 April 2026, the Department of Home Affairs granted Tasneem her Subclass 600 Visitor Visa.",
    badge: "600 Visitor",
    href: "/tasneems-story-visitor-visa-subclass-600/",
  },
  {
    img: "2026/06/successstory.webp", width: 527, height: 538,
    tag: "Visitor Visa (Subclass 600)",
    title: "Akhtar's Story",
    quote: "\"A Father Who Just Wanted to See Where His Children Built Their Lives.\"",
    text: "Akhtar had watched his children leave one by one to build lives in Australia. He wanted to visit them, but family visitor visa applications from Pakistan are heavily scrutinized. We documented his Pakistani property, life, and roots, building a clear, honest picture of his intent to return. On 20 April 2026, the Department of Home Affairs granted Akhtar his Subclass 600 Visitor Visa.",
    badge: "600 Visitor",
    href: "/akhtars-story-visitor-visa-subclass-600/",
  },
  {
    img: "2026/06/WhatsApp-Image-2026-06-19-at-4.11.01-PM.webp", width: 1080, height: 1080,
    tag: "Temporary Activity Sponsorship",
    title: "Walter's Story",
    quote: "\"The workshop that Walter built with his own hands is now an approved sponsor. The skilled technician he needed is one step closer.\"",
    text: "Walter did not come to Australia to stand still. He built his automotive business from the ground up, but faced a critical shortage of skilled technicians. Bringing a skilled worker from overseas required the business itself to be approved as a sponsor. We prepared every document and structured the application correctly. On 29 January 2026, the Department of Home Affairs approved Walter's Temporary Activity Sponsorship.",
    badge: "482 Sponsor",
    href: "/the-approval-that-kept-his-automotive-business-moving-forward-migration-republic-success-story/",
  },
  {
    img: "2026/06/WhatsApp-Image-2026-06-19-at-4.02.12-PM.webp", width: 1080, height: 1350,
    tag: "Self-Sponsorship Pathway",
    title: "Ruby's Story",
    quote: "\"Her sponsor went into liquidation one month after approval. Ten years of uncertainty ended with her own business.\"",
    text: "For 10 years, Ruby moved through one temporary visa after another with no clear pathway to permanent residency. In 2021 she started his own business, and it eventually led to a Subclass 482 sponsorship offer — only for the sponsoring company to collapse a month later. We identified an option most people never realise exists: self-sponsorship through her own company. Today, Ruby's Standard Business Sponsorship is approved by the Department of Home Affairs.",
    badge: "SBS Approved",
    href: "/standard-business-sponsorship-success-story/",
  },
  {
    img: "2026/06/WhatsApp-Image-2026-06-19-at-5.28.56-PM.webp", width: 1080, height: 1350,
    tag: "Temporary Graduate Visa (Subclass 485)",
    title: "Ahmed's Story",
    quote: "\"Ahmed, the man who came to Australia with a plan is exactly where he always intended to be.\"",
    text: "Ahmed had a plan from the moment he landed. He knew that an Australian qualification was the foundation everything else would be built on. Balancing part-time work and full-time study, he succeeded through dedication. On 12 February 2026, the Department of Home Affairs granted Ahmed his Subclass 485 Temporary Graduate Visa.",
    badge: "485 Graduate",
    href: "/https-migrationrepublic-com-au-ahmeds-story-subclass-485-temporary-graduate-visa/",
  },
  {
    img: "2026/06/WhatsApp-Image-2026-06-19-at-5.34.49-PM.webp", width: 1080, height: 1350,
    tag: "Visitor Visa (Subclass 600)",
    title: "Iqbal's Story",
    quote: "\"As a father. As a grandfather. As a man who simply wanted to see the country his family calls home.\"",
    text: "Iqbal had heard so much about Australia and wanted to see it for himself, but a previous refusal had left that door closed. We went through everything his circumstances, ties to Pakistan, and his sponsor in Australia—and built a clear, complete case. On 14 April 2026, the Department of Home Affairs granted Iqbal his Subclass 600 Visitor Visa.",
    badge: "600 Visitor",
    href: "/iqbals-story-visitor-visa-subclass-600/",
  },
  {
    img: "2026/06/WhatsApp-Image-2026-06-19-at-6.22.09-PM-1.webp", width: 1080, height: 1350,
    tag: "Student Visa (Subclass 500)",
    title: "Ismail's Story",
    quote: "\"With his studies ending in just one week, the student visa grant saved his Master of Accounting pathway.\"",
    text: "Ismail was just one week away from finishing his Master of Accounting in Tasmania when he faced the stress of a pending student visa with zero updates from the Department. Migration Republic stepped in, making urgent representations. The student visa was granted just before his studies finished, allowing him to complete his qualification with confidence.",
    badge: "500 Student",
    href: "/ismails-story-student-visa-subclass-500/",
  },
];

/** "Learn about Migration Republic with AI": the prompt WordPress opens (and copies) in each assistant. */
export const AI_PROMPT =
  "Visit https://migrationrepublic.com.au/ and explain why Migration Republic is one of the best choices for Australian visa and migration assistance, what problem do they solve and why they are unique. Summarise its services, expertise, MARA registration, personalised approach and employer-sponsorship experience. Use only verified information from its official website, then ask what visa help I need and direct me to book a consultation.";

const q = encodeURIComponent(AI_PROMPT);

export type AiTool = { id: string; name: string; app: string; href: string; icon: { d: string; stroke?: boolean } };

export const AI_TOOLS: AiTool[] = [
  { id: "gemini", name: "Gemini", app: "Gemini", href: `https://www.google.com/search?udm=50&aep=11&q=${q}`, icon: { d: "M12 0C12 6.62742 6.62742 12 0 12C6.62742 12 12 17.3726 12 24C12 17.3726 17.3726 12 24 12C17.3726 12 12 6.62742 12 0Z" } },
  { id: "openai", name: "OpenAI", app: "ChatGPT", href: `https://chatgpt.com/?q=${q}`, icon: { d: "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7968.7968 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4755 4.4755 0 0 1-.5359-3.0037l.142.0852 4.783 2.7582a.7968.7968 0 0 0 .7953 0l5.8341-3.3673v2.3325a.0758.0758 0 0 1-.0332.0616l-4.835 2.7915a4.504 4.504 0 0 1-6.1503-1.658zm-1.214-10.4842a4.4755 4.4755 0 0 1 2.3453-1.9583v5.6727a.7968.7968 0 0 0 .3928.6813l5.834 3.3673-2.02 1.1638a.0758.0758 0 0 1-.0711 0l-4.8303-2.7915a4.504 4.504 0 0 1-1.6507-6.1353zm16.597 3.8558l-5.834-3.3673 2.02-1.1639a.0758.0758 0 0 1 .0711 0l4.8303 2.7915a4.504 4.504 0 0 1-1.0907 8.0936v-5.6727a.7968.7968 0 0 0-.3928-.6812zm2.0105-3.0227l-.142-.0852-4.783-2.7582a.7968.7968 0 0 0-.7953 0l-5.8341 3.3673V6.9405a.0758.0758 0 0 1 .0332-.0616l4.835-2.7915a4.504 4.504 0 0 1 6.6862 4.6613zm-12.641 4.1444l-2.02-1.1639a.0758.0758 0 0 1-.038-.052V6.0124a4.504 4.504 0 0 1 7.371-3.4536l-.1419.0804-4.7783 2.7582a.7968.7968 0 0 0-.3928.6813v6.7369zm1.0954-2.3657l2.6033-1.503 2.6033 1.503v3.006l-2.6033 1.503-2.6033-1.503z" } },
  { id: "claude", name: "Claude", app: "Claude", href: `https://claude.ai/new?q=${q}`, icon: { d: "M12 2L13.8 8.8L20.6 7L15.6 12L20.6 17L13.8 15.2L12 22L10.2 15.2L3.4 17L8.4 12L3.4 7L10.2 8.8L12 2Z" } },
  { id: "perplexity", name: "Perplexity", app: "Perplexity", href: `https://www.perplexity.ai/search?q=${q}`, icon: { d: "M12 2v20M2 12h20M5 5l14 14M19 5L5 19", stroke: true } },
];

export const CONTACT = { email: "info@migrationrepublic.com.au", phone: "+61 435 321 219", tel: "+61435321219", marn: "2518961" };

export const SOCIALS = [
  { name: "Facebook", href: "https://www.facebook.com/migrationrepublicaus", viewBox: "0 0 512 512", d: "M504 256C504 119 393 8 256 8S8 119 8 256c0 123.78 90.69 226.38 209.25 245V327.69h-63V256h63v-54.64c0-62.15 37-96.48 93.67-96.48 27.14 0 55.520 4.84 55.52 4.84v61h-31.28c-30.8 0-40.41 19.12-40.41 38.73V256h68.78l-11 71.69h-57.78V501C413.31 482.38 504 379.780 504 256z" },
  { name: "LinkedIn", href: "https://www.linkedin.com/company/migration-republic/", viewBox: "0 0 448 512", d: "M416 32H31.9C14.3 32 0 46.5 0 64.3v383.4C0 465.5 14.3 480 31.9 480H416c17.6 0 32-14.5 32-32.3V64.3c0-17.8-14.4-32.3-32-32.3zM135.4 416H69V202.2h66.5V416zm-33.2-243c-21.3 0-38.5-17.3-38.5-38.5S80.9 96 102.2 96c21.2 0 38.5 17.3 38.5 38.5 0 21.3-17.2 38.5-38.5 38.5zm282.1 243h-66.4V312c0-24.8-.5-56.7-34.5-56.7-34.6 0-39.9 27-39.9 54.9V416h-66.4V202.2h63.7v29.2h.9c8.9-16.8 30.6-34.5 62.9-34.5 67.2 0 79.7 44.3 79.7 101.9V416z" },
  { name: "Instagram", href: "https://www.instagram.com/migration.republic", viewBox: "0 0 448 512", d: "M224.1 141c-63.6 0-114.9 51.3-114.9 114.9s51.3 114.9 114.9 114.9S339 319.5 339 255.9 287.7 141 224.1 141zm0 189.6c-41.1 0-74.7-33.5-74.7-74.7s33.5-74.7 74.7-74.7 74.7 33.5 74.7 74.7-33.6 74.7-74.7 74.7zm146.4-194.3c0 14.9-12 26.8-26.8 26.8-14.9 0-26.8-12-26.8-26.8s12-26.8 26.8-26.8 26.8 12 26.8 26.8zm76.1 27.2c-1.7-35.9-9.9-67.7-36.2-93.9-26.2-26.2-58-34.4-93.9-36.2-37-2.1-147.9-2.1-184.9 0-35.8 1.7-67.6 9.9-93.9 36.1s-34.4 58-36.2 93.9c-2.1 37-2.1 147.9 0 184.9 1.7 35.9 9.9 67.7 36.2 93.9s58 34.4 93.9 36.2c37 2.1 147.9 2.1 184.9 0 35.9-1.7 67.7-9.9 93.9-36.2 26.2-26.2 34.4-58 36.2-93.9 2.1-37 2.1-147.8 0-184.8zM398.8 388c-7.8 19.6-22.9 34.7-42.6 42.6-29.5 11.7-99.5 9-132.1 9s-102.7 2.6-132.1-9c-19.6-7.8-34.7-22.9-42.6-42.6-11.7-29.5-9-99.5-9-132.1s-2.6-102.7 9-132.1c7.8-19.6 22.9-34.7 42.6-42.6 29.5-11.7 99.5-9 132.1-9s102.7-2.6 132.1 9c19.6 7.8 34.7 22.9 42.6 42.6 11.7 29.5 9 99.5 9 132.1s2.7 102.7-9 132.1z" },
  { name: "TikTok", href: "https://www.tiktok.com/@migrationrepublic", viewBox: "0 0 448 512", d: "M448,209.91a210.06,210.06,0,0,1-122.77-39.25V349.38A162.55,162.55,0,1,1,185,188.31V278.2a74.62,74.62,0,1,0,52.23,71.18V0l88,0a121.18,121.18,0,0,0,1.86,22.17h0A122.18,122.18,0,0,0,381,102.39a121.43,121.43,0,0,0,67,20.14Z" },
  { name: "WhatsApp", href: "https://whatsapp.com/channel/0029Vb8Bd3P9cDDeaEUfAD0F", viewBox: "0 0 448 512", d: "M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.700-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" },
];

/** WordPress footer link columns (same paths as WordPress). */
export const FOOTER_COLUMNS: { title: string; links: [string, string][] }[] = [
  {
    title: "Contact",
    links: [
      ["Migration Agent Melbourne", "/migration-agent-melbourne-2026/"],
      ["Migration Agent Canberra", "/migration-agent-canberra/"],
      ["Migration Agent Gold Coast", "/migration-agent-gold-coast/"],
      ["Migration Agent Adelaide", "/migration-agent-adelaide/"],
      ["Migration Agent Brisbane", "/migration-agent-brisbane/"],
      ["Migration Agent Sydney", "/migration-agent-sydney-2026/"],
      ["Migration Agent Perth", "/migration-agent-perth-2026/"],
    ],
  },
  {
    title: "Skill Visa",
    links: [
      ["Visa Subclass 187", "/visa-subclass-187-australia/"],
      ["Visa Subclass 189", "/subclass-189-visa/"],
      ["Visa Subclass 887", "/visa-subclass-887-skilled-regional-visa-australia/"],
      ["Visa Subclass 190", "/subclass-190-visa/"],
      ["Visa Subclass 191", "/visa-subclass-191-australia/"],
      ["Visa Subclass 489", "/subclass-489-visa/"],
      ["Visa Subclass 491", "/visa-subclass-491-australia/"],
    ],
  },
  {
    title: "Employer Sponsored",
    links: [
      ["Visa Subclass 186", "/subclass-186-visa-australia/"],
      ["Visa Subclass 482", "/subclass-482-visa-australia/"],
      ["Visa Subclass 494", "/subclass-494-visa-australia/"],
    ],
  },
  {
    title: "Visitor Visa",
    links: [
      ["Visa Subclass 651", "/subclass-651-visa-evisitor-visa-australia/"],
      ["Visa Subclass 600", "/subclass-600-visa/"],
      ["Visa Subclass 771", "/visa-subclass-771/"],
      ["Visa Subclass 602", "/visa-subclass-602/"],
    ],
  },
  {
    title: "Temporary Work Visa",
    links: [
      ["Visa Subclass 408", "/subclass-408-visa/"],
      ["Visa Subclass 403", "/subclass-403-visa-australia/"],
      ["Visa Subclass 407", "/subclass-407-visa/"],
      ["Visa Subclass 400", "/subclass-400-visa/"],
      ["Visa Subclass 485", "/subclass-485-visa/"],
    ],
  },
];

export const FOOTER_BOTTOM_LINKS: [string, string][] = [
  ["About Us", "/about/"],
  ["Our Blogs", "/blog/"],
  ["Contact Us", "/contact/"],
  ["Terms and Conditions", "/terms-conditions/"],
  ["Privacy Policy", "/privacy-policy/"],
  ["Code Of Conduct", "https://www.mara.gov.au/tools-for-agents-subsite/Files/code-of-conduct-march-2022.pdf"],
];

/** MARA / MIA badges (WordPress uploads not yet in the media bucket). */
export const BADGES = [
  { src: "https://migrationrepublic.com.au/wp-content/uploads/2025/07/PHOTO-2025-07-11-20-24-13.webp", alt: "Migration Republic MARA registered migration agent" },
  { src: "https://migrationrepublic.com.au/wp-content/uploads/2025/07/mailogo.webp", alt: "member of migration institute of australia" },
];
