# modules/cms

**Owns:** the SEO Admin CMS at `/seo-admin` ([seo-admin-build-prompt.md](../../../seo-admin-build-prompt.md)). That covers the content model (post types: posts, pages, occupations, visa subclasses, appeals, success stories, visa solutions, city pages), the editor backend, revisions, publishing, taxonomies, authors, media, SEO settings, users and roles (`seo_*`), and the audit log.

**May depend on:** `seo`, `notifications`, `settings`, `lib/`, `config/`.

**Status:** backend chunk B1 (foundation) is done. See [docs/cms/README.md](../../../docs/cms/README.md) for the build plan and every adaptation of the spec.

**Layout:**
- `core/`: browser-safe logic shared by the API and (later) the admin UI: permissions matrix, settings defaults/validation/templates, slugs. No server imports.
- `services/`: server-only (`import "server-only"` via the Supabase clients). Holds `db()`/`must()`, `SeoError`, single sign-on auth, the API `handler()` guard, audit, crypto, settings, users.
- `legacy/`: immigrationagentnearme.com content sources, until the CMS replaces them.
- HTTP API: `src/app/api/v1/**/route.ts`. Each route is a thin `handler(permission, fn)` call into a service.

No barrel `index.ts`. Boundaries are enforced by ESLint; see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
