/**
 * Supabase admin client (service-role key → bypasses RLS).
 * Used by the backend for privileged work: material ingestion, embedding writes,
 * and verifying user JWTs. Returns null when Supabase isn't configured, so the
 * platform degrades gracefully to client-only (Dexie) mode.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../env';

let _admin: SupabaseClient | null | undefined;

export function supabaseAdmin(): SupabaseClient | null {
  if (_admin !== undefined) return _admin;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    _admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } else {
    _admin = null;
  }
  return _admin;
}

export const supabaseEnabled = () => supabaseAdmin() !== null;

/** Verify a user access token (Bearer JWT) → returns the user id + role, or null. */
export async function verifyUser(authHeader?: string): Promise<{ id: string; role: string } | null> {
  const admin = supabaseAdmin();
  if (!admin || !authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: profile } = await admin
    .from('profiles').select('role').eq('id', data.user.id).single();
  return { id: data.user.id, role: profile?.role ?? 'student' };
}
