import { createClient } from '@supabase/supabase-js'
const supabaseUrl = 'https://ckkvsipagdscaiiefpwi.supabase.co'
const supabaseKey = process.env.sb_publishable_fgD0AZqOXybFBkHIVH3Psg_RnIwIFlw
const supabase = createClient(supabaseUrl, supabaseKey)