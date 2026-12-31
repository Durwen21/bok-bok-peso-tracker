import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// Supabase's dashboard calls this the "publishable" key; the local CLI still prints it as "anon".
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined

export const isConfigured = Boolean(url && key)

// The anon (publishable) key is safe in the browser: all access is gated by RLS.
// Never put a service-role key in any VITE_* variable.
export const supabase = createClient(url ?? 'http://localhost:54421', key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
})
