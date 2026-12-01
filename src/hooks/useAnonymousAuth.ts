import { useCallback, useEffect, useState } from 'react';
import { ensureAnonymousSession, supabase } from '../lib/supabase';
import { toGameError, type GameError } from '../lib/errors';

/**
 * ล็อกอินแบบไม่ต้องสมัคร — เรียกใช้เฉพาะในส่วนของโหมด MULTIPLAYER
 * session ถูกเก็บใน localStorage → refresh แล้วยังเป็น user เดิม (กลับเข้าห้องเดิมได้)
 */
export function useAnonymousAuth(enabled: boolean) {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<GameError | null>(null);

  const signIn = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await ensureAnonymousSession();
      setUserId(user.id);
    } catch (e) {
      setError(toGameError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void signIn();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, [enabled, signIn]);

  return { userId, loading, error, retry: signIn };
}
