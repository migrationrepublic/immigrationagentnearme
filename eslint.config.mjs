import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// ── Architecture boundaries (see docs/ARCHITECTURE.md §4) ────────────────────
// Layers, top to bottom:  app → components → modules → lib/config/types
// A layer may import from layers below it, never above. Within modules, the
// dependency graph must stay acyclic (lower-level modules listed last):
//   crm, cms, immigration-tools, ai-assistant → seo, notifications → settings
const NO_APP = { group: ["@/app/*"], message: "Nothing imports from app/ — it is the routing layer. Move shared code into a module or lib." };
const NO_SERVICE_ROLE_IN_UI = {
  group: ["@/lib/supabase/admin", "@/lib/supabase/server", "@/modules/*/services/*", "@/lib/auth"],
  message: "UI components must not touch the database or auth directly. Call a Server Action from the owning module instead.",
};
const restrict = (...patterns) => ["error", { patterns }];

const boundaries = [
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": restrict(NO_APP) },
  },
  {
    files: ["src/lib/**/*.{ts,tsx}", "src/config/**/*.{ts,tsx}", "src/types/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrict(NO_APP, {
        group: ["@/modules/*", "@/components/*"],
        message: "lib/, config/ and types/ are the lowest layer and must not depend on modules or components.",
      }),
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": restrict(NO_APP, NO_SERVICE_ROLE_IN_UI) },
  },
  {
    files: ["src/modules/settings/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrict(NO_APP, {
        group: ["@/modules/*", "!@/modules/settings"],
        message: "settings is the base module and must not depend on other modules.",
      }, { group: ["@/components/*"], message: "Modules hold logic, not UI." }),
    },
  },
  {
    files: ["src/modules/notifications/**/*.{ts,tsx}", "src/modules/seo/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrict(NO_APP, {
        group: ["@/modules/crm", "@/modules/cms", "@/modules/immigration-tools", "@/modules/ai-assistant", "@/modules/auth", "@/modules/analytics", "@/modules/migration"],
        message: "Low-level modules (notifications, seo) may only depend on settings and lib.",
      }, { group: ["@/components/*"], message: "Modules hold logic, not UI." }),
    },
  },
  {
    files: ["src/modules/**/*.{ts,tsx}"],
    ignores: ["src/modules/settings/**", "src/modules/notifications/**", "src/modules/seo/**"],
    rules: {
      "no-restricted-imports": restrict(NO_APP, {
        group: ["@/components/*"],
        message: "Modules hold logic, not UI. Put components in src/components/<area>/.",
      }),
    },
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...boundaries,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "scratch/**",
  ]),
]);

export default eslintConfig;
