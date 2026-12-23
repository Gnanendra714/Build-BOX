import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { AppAuthUser } from '../../types/billbox';

const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env || {};
const supabaseUrl = (viteEnv.VITE_SUPABASE_URL || '').trim();
const supabaseKey = (
  viteEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
  viteEnv.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

export function isValidSupabaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'));
  } catch {
    return false;
  }
}

export const isSupabaseConfigured =
  isValidSupabaseUrl(supabaseUrl) && supabaseKey.length > 20;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null;

export const RECEIPTS_BUCKET = 'receipts';
export const AVATARS_BUCKET = 'avatars';

export function mapSupabaseUser(user: User | null): AppAuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const rawName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (user.email ? user.email.split('@')[0] : 'Bill Box User');
  const rawAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    '';

  return {
    uid: user.id,
    email: user.email || '',
    displayName: rawName,
    photoURL: rawAvatar,
    emailConfirmed: Boolean(user.email_confirmed_at),
  };
}
