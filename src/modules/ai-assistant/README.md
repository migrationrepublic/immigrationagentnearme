# modules/ai-assistant

**Owns:** Immigration assistant: knowledge base built from published CMS content, retrieval with citations, conversation history, lead qualification → CRM, human handoff, disclaimers.

**May depend on:** `cms` (read published content), `crm` (create leads), `notifications`, `settings`.

**Status:** Phase 7. Today's chatbot is `src/app/api/chat` + `src/components/chatbot`.

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
