import "server-only";
import { createClient } from '@supabase/supabase-js'
import { env } from '@/config/env'

/**
 * SERVICE-ROLE Supabase client. Bypasses Row Level Security entirely.
 *
 * Server-only (env validation refuses to start without the key on the server,
 * and the key is never exposed to the browser). Every caller is responsible
 * for authorization BEFORE using it: requireAdmin()/permission checks in
 * actions, signature verification in webhooks, token checks in public flows.
 *
 * Allowed importers: src/modules/<module>/services/**, src/lib/** infrastructure,
 * webhook/route handlers. Never import from components or client code.
 */
export const supabaseServer = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
})
