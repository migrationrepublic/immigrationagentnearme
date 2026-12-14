# modules/migration

**Owns:** WordPress → CMS migration logic: export, classification, import (idempotent by WordPress ID), media import, redirect import, URL/metadata baseline and diff validation. `scripts/*` are thin CLIs over this module.

**May depend on:** `cms`, `seo`, `settings`.

**Status:** Phase 5. See SEO_MIGRATION_PLAN.md.

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
