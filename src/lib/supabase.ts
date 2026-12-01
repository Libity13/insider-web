import { createClient, type User } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.warn('[supabase] Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — multiplayer mode will not work.');
}

export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'missing-anon-key');

/**
 * เรียกเฉพาะตอนเข้าโหมด MULTIPLAYER เท่านั้น
 * (โหมดเครื่องเดียวต้องเล่นได้แม้ไม่มีเน็ต)
 */
export async function ensureAnonymousSession(): Promise<User> {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) return session.user;

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) throw error ?? new Error('Anonymous sign-in failed');
  return data.user;
}
