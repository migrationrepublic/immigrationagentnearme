# modules/settings

**Owns:** Business identity and application settings shared by every module: business name, MARN, address, phone, email, logo, social links, invoice defaults.

**May depend on:** Nothing (base module). `lib/`, `config/`, `types/` only.

**Status:** Active — `services/settings.service.ts`, `actions/settings.ts` (admin form).

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
