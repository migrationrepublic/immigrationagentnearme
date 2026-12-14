import { createBrowserClient } from '@supabase/ssr'
import { env } from '@/config/env'

export const supabase = createBrowserClient(env.SUPABASE_URL, env.SUPABASE_KEY)

