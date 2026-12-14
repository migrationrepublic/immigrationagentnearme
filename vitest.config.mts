import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // server-only throws outside a React Server Components bundle; tests run
      // server code directly, so it is a no-op here.
      "server-only": fileURLToPath(new URL("./tests/helpers/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    // Placeholder values only — tests mock Supabase, Stripe and email, and must
    // never reach a real service.
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://placeholder.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
      STRIPE_SECRET_KEY: "sk_test_placeholder",
      STRIPE_WEBHOOK_SECRET: "whsec_placeholder",
      RESEND_API_KEY: "re_placeholder",
      EMAIL_FROM: "test@example.com",
      ADMIN_EMAIL: "admin@example.com",
      GEMINI_API_KEY: "test-gemini-key",
      WORDPRESS_WEBHOOK_SECRET: "test-wp-secret",
    },
  },
});
