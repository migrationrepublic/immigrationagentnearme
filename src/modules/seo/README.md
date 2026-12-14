# modules/seo

**Owns:** Metadata engine, canonical rules, JSON-LD schema engine, redirects, sitemaps, robots/llms.txt, indexing controls, SEO validation.

**May depend on:** `settings` only. CMS and other modules call into `seo`, never the reverse.

**Status:** Seed — `json-ld.ts` (city pages). Built out in Phase 4. See docs/ARCHITECTURE.md §6.

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
