import { createClient } from "@supabase/supabase-js"

/**
 * Supabase client with the secret (service role) key. It bypasses row-level
 * security, so only server route handlers may import it, never a component.
 * Returns null when SUPABASE_SECRET_KEY isn't configured.
 */
export function createSupabaseAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY
  if (!secretKey) return null

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
