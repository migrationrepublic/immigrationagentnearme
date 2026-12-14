# modules/notifications

**Owns:** Outbound messaging: transactional email (Resend) and email templates. Later: SMS/WhatsApp, admin alerts.

**May depend on:** `settings` (branding in emails).

**Status:** Active — `email.ts` (legacy helpers), `email.service.ts`, `templates/`. To be consolidated into one service.

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
