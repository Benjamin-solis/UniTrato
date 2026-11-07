import { createClient } from '@supabase/supabase-js'

// Production must use the restored UniTrato project. Cloudflare Pages can
// retain stale environment variables, so validate the configured URL and
// fall back to the project that contains the application's schema.
const restoredSupabaseUrl = 'https://nneuewavherrhjxxeesa.supabase.co'
const restoredSupabaseKey = 'sb_publishable_HN1g-hUiSprV22EmViOeTw_w7Juwfj9'
const configuredUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseUrl = configuredUrl?.includes('nneuewavherrhjxxeesa.supabase.co')
  ? configuredUrl
  : restoredSupabaseUrl
// Ignore stale Cloudflare keys: this key belongs to the restored project above.
const supabaseKey = restoredSupabaseKey

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Falta configurar Supabase')
}
export const supabase = createClient(supabaseUrl, supabaseKey)
