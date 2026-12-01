import { useEffect, useState } from 'react';

/**
 * นับถอยหลังถึง endsAt
 * - โหมดแยกเครื่อง: ส่ง now = serverNow (ชดเชย clock offset)
 * - โหมดเครื่องเดียว: ใช้ Date.now ได้เลย
 */
export function useCountdown(
  endsAt: string | number | null,
  now: () => number = Date.now,
): { remainingMs: number | null; isExpired: boolean } {
  const end = endsAt == null ? null : typeof endsAt === 'number' ? endsAt : new Date(endsAt).getTime();
  const [remainingMs, setRemainingMs] = useState<number | null>(() =>
    end == null ? null : Math.max(0, end - now()),
  );

  useEffect(() => {
    if (end == null) {
      setRemainingMs(null);
      return;
    }
    const tick = () => setRemainingMs(Math.max(0, end - now()));
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [end, now]);

  return { remainingMs, isExpired: remainingMs === 0 };
}

export function formatMs(ms: number | null): string {
  if (ms == null) return '--:--';
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
