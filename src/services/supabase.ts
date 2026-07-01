import { createClient } from '@supabase/supabase-js';

const URL  = import.meta.env.VITE_SUPABASE_URL  || '';
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabaseEnabled = Boolean(URL && ANON);

export const supabase = supabaseEnabled
  ? createClient(URL, ANON, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : null;

if (!supabaseEnabled) {
  console.info('[supabase] disabled — VITE_SUPABASE_URL/ANON_KEY not set.');
}
