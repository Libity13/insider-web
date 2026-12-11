// ป๊อปอัปประกาศเหตุการณ์ให้ทุกเครื่องเห็นพร้อมกัน (โหมดแยกเครื่อง)
//   * มีคนกด "รู้ตัว Insider แล้ว" → ใครชี้ใคร + ผล — ชี้ผิด คนชี้กิน 1 แก้วแล้วเล่นต่อ (house rule)
//   * ทายคำถูกแล้วเข้าโหวต → "ยังหา Insider ไม่ได้ — โหวตต่อ"
//   * Master กดทดเวลา → แถบบนจอ 5 วิ (ไม่ใช้กล่องกลางจอ: ตอนใกล้หมดเวลา Master ต้องกดทายถูกได้ทันที)
// ประกาศเฉพาะสิ่งที่เกิดขึ้นตอนเปิดจออยู่ — refresh แล้วไม่ประกาศของเก่าซ้ำ
import { useEffect, useRef, useState } from 'react';
import { TimerReset, Vote } from 'lucide-react';
import { InsiderMark } from './InsiderMark';
import { useI18n } from '@/lib/i18n';
import { EXTEND_SEC, type Phase, type Room, type RoomPlayer } from '@/types/game';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from './kit';

interface Notice {
  id: string;
  kind: 'accuse' | 'vote';
  title: string;
  body: string;
  tone: 'good' | 'bad' | 'neutral';
}

const AUTO_CLOSE_MS = 6000;
const TOAST_MS = 5000;

export function Announcer({ room, players }: { room: Room | null; players: RoomPlayer[] }) {
  const { t } = useI18n();
  const [queue, setQueue] = useState<Notice[]>([]);
  const seenAccusers = useRef<Set<string> | null>(null);
  const prevPhase = useRef<Phase | null>(null);
  const roundRef = useRef<number | null>(null);

  const nameOf = (uid: string | null) => players.find((p) => p.user_uid === uid)?.nickname ?? '…';

  // การชี้ตัว
  useEffect(() => {
    if (!room) return;
    // ตาใหม่ → ล้างรายการที่ประกาศแล้ว
    if (roundRef.current !== room.round_no) {
      roundRef.current = room.round_no;
      seenAccusers.current = null;
    }
    const accusers = players.filter((p) => p.accused_uid);
    if (seenAccusers.current === null) {
      seenAccusers.current = new Set(accusers.map((p) => p.user_uid)); // ครั้งแรก: จำไว้ ไม่ประกาศ
      return;
    }
    const fresh = accusers.filter((p) => !seenAccusers.current!.has(p.user_uid));
    if (fresh.length === 0) return;
    fresh.forEach((p) => seenAccusers.current!.add(p.user_uid));
    setQueue((q) => [
      ...q,
      ...fresh.map<Notice>((p) => ({
        id: `accuse-${room.round_no}-${p.user_uid}`,
        kind: 'accuse',
        title: t('announce.accuse', { who: p.nickname, target: nameOf(p.accused_uid) }),
        body: p.accused_correct ? t('announce.accuseRight', { target: nameOf(p.accused_uid) }) : t('announce.accuseWrong', { who: p.nickname }),
        tone: p.accused_correct ? 'good' : 'bad',
      })),
    ]);
  }, [players, room?.round_no]); // eslint-disable-line react-hooks/exhaustive-deps

  // ทายคำ → โหวต
  useEffect(() => {
    if (!room) return;
    const before = prevPhase.current;
    prevPhase.current = room.phase;
    if (before !== 'GUESSING' || room.phase !== 'VOTING' || !room.guesser_uid) return;
    const guesser = nameOf(room.guesser_uid);
    setQueue((q) => [
      ...q,
      {
        id: `vote-${room.round_no}`,
        kind: 'vote',
        title: t('announce.guessed', { name: guesser }),
        body: t('announce.toVote'),
        tone: 'neutral',
      },
    ]);
  }, [room?.phase, room?.round_no]); // eslint-disable-line react-hooks/exhaustive-deps

  // ทดเวลา
  const [extension, setExtension] = useState<{ id: string; count: number } | null>(null);
  const seenExtend = useRef<{ round: number; count: number } | null>(null);
  const extendCount = room?.extend_count ?? 0;
  useEffect(() => {
    if (!room) return;
    const before = seenExtend.current;
    seenExtend.current = { round: room.round_no, count: extendCount };
    if (!before || before.round !== room.round_no || extendCount <= before.count) return;
    setExtension({ id: `${room.round_no}-${extendCount}`, count: extendCount });
  }, [room?.round_no, extendCount]); // eslint-disable-line react-hooks/exhaustive-deps
  // แยกตัวจับเวลาออกมา — ขึ้นตาใหม่ระหว่างที่แถบยังแสดงอยู่ แถบต้องไม่ค้าง
  useEffect(() => {
    if (!extension) return;
    const id = window.setTimeout(() => setExtension(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [extension]);

  const current = queue[0] ?? null;
  const dismiss = () => setQueue((q) => q.slice(1));

  useEffect(() => {
    if (!current) return;
    const id = window.setTimeout(dismiss, AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toneClass = current?.tone === 'good' ? 'text-primary' : current?.tone === 'bad' ? 'text-destructive' : 'text-foreground';

  return (
    <>
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-40 mx-auto max-w-md px-5 pt-safe">
      {extension && (
        <p key={extension.id} className="flex animate-rise items-center justify-center gap-2 rounded-2xl border border-primary bg-card px-4 py-3 text-center font-semibold text-primary shadow-lg">
          <TimerReset aria-hidden className="size-5 shrink-0" />
          {t('extend.notice', {
            n: extension.count,
            drink: t(`extend.drink.${extension.count as 1 | 2 | 3}`),
            sec: EXTEND_SEC * extension.count,
          })}
        </p>
      )}
    </div>
    <Dialog open={!!current} onOpenChange={(open) => !open && dismiss()}>
      {current && (
        <DialogContent showCloseButton={false} className="rounded-3xl border-border bg-card text-center sm:max-w-sm">
          {current.kind === 'accuse' ? (
            <InsiderMark className="mx-auto size-12 text-destructive" />
          ) : (
            <Vote aria-hidden className="mx-auto size-8 text-primary" />
          )}
          <DialogTitle className="font-display text-2xl leading-tight">{current.title}</DialogTitle>
          <DialogDescription className={`text-lg font-semibold ${toneClass}`}>{current.body}</DialogDescription>
          <Button onClick={dismiss}>{t('announce.ok')}</Button>
        </DialogContent>
      )}
    </Dialog>
    </>
  );
}
