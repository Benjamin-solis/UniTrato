import { createClient } from '@supabase/supabase-js'

const restoredSupabaseUrl = 'https://nneuewavherrhjxxeesa.supabase.co'
const restoredSupabaseKey = 'sb_publishable_HN1g-hUiSprV22EmViOeTw_w7Juwfj9'
const configuredUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseUrl = configuredUrl?.includes('nneuewavherrhjxxeesa.supabase.co')
  ? configuredUrl
  : restoredSupabaseUrl
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || restoredSupabaseKey

export const supabase = createClient(supabaseUrl, supabaseKey)
