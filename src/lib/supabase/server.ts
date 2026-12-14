import "server-only";
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { env } from '@/config/env'

/**
 * Supabase client bound to the current request's auth cookies (anon key + the
 * signed-in user's session). Queries run AS THE USER, so RLS applies.
 *
 * Use for: verifying who is signed in (auth.getClaims()) and user-scoped reads.
 * Note: calling cookies() makes the route dynamic — never use this client to
 * load public website content (that must stay statically cacheable).
 */
export async function createClientForAction() {
  const cookieStore = await cookies()

  return createServerClient(env.SUPABASE_URL, env.SUPABASE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // The `setAll` method was called from a Server Component.
          // This can be ignored if you have proxy refreshing user sessions.
        }
      },
    },
  })
}
