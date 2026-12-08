import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useAnonymousAuth } from '../../hooks/useAnonymousAuth';
import { useMultiplayerRoom } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Announcer } from '../../components/Announcer';
import { GameShell, useRoundSteps } from '../../components/GameShell';
import { Hourglass } from '../../components/Hourglass';
import { Button } from '../../components/kit';
import { LobbyScreen } from './LobbyScreen';
import { WordSelectScreen } from './WordSelectScreen';
import { GuessingScreen } from './GuessingScreen';
import { VotingScreen } from './VotingScreen';
import { ResultScreen } from './ResultScreen';

interface Props {
  roomId: string;
  onExit: () => void;   // กลับหน้าแรก (ออกห้อง / โดนเตะ / ห้องถูกยุบ)
}

export const inviteLink = (code: string) => `${window.location.origin}${window.location.pathname}?room=${code}`;

function RoomCode({ code }: { code: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(inviteLink(code));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`${t('lobby.roomCode')} ${code} — ${t('lobby.copyLink')}`}
      className="-ml-2 flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 font-mono text-lg tracking-[0.3em] text-paper hover:bg-dusk"
    >
      {code}
      {copied ? <Check aria-hidden className="size-4 text-sand" /> : <Copy aria-hidden className="size-4 text-haze" />}
      <span className="sr-only" aria-live="polite">{copied ? t('lobby.copied') : ''}</span>
    </button>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-dvh place-items-center p-6 text-center text-haze">{children}</div>;
}

export function MultiplayerGame({ roomId, onExit }: Props) {
  const { t } = useI18n();
  const auth = useAnonymousAuth(true);
  const game = useMultiplayerRoom(roomId, auth.userId);
  const steps = useRoundSteps();

  // ห้องถูกยุบ / โดนเตะ / ห้องถูกลบไปแล้ว → กลับหน้าแรก
  // โดนเตะ: RLS ตัดสิทธิ์ทันที → อ่านห้องได้ null (หรือได้ห้องแต่ไม่พบตัวเอง)
  // ถ้าอ่านไม่ได้เพราะเน็ต (มี error) ไม่ต้องพาออก ให้ผู้เล่นเลือกเอง
  const loaded = !auth.loading && !!auth.userId && !game.loading;
  const gone = loaded && !game.error && (!game.room || game.isClosed || !game.me);
  useEffect(() => {
    if (!gone) return;
    const id = window.setTimeout(onExit, 1500);
    return () => window.clearTimeout(id);
  }, [gone, onExit]);

  // ล็อกอินไม่สำเร็จ: useMultiplayerRoom จะไม่เริ่มโหลด (ไม่มี userId) — ต้องมีทางออกเอง
  if (auth.error && !auth.userId) {
    return (
      <Centered>
        <div className="w-full max-w-sm space-y-4">
          <ErrorBanner error={auth.error} />
          <Button onClick={auth.retry}>{t('common.retry')}</Button>
          <Button variant="ghost" onClick={onExit}>{t('common.back')}</Button>
        </div>
      </Centered>
    );
  }
  if (!loaded) {
    return (
      <Centered>
        <div className="flex flex-col items-center gap-4">
          <Hourglass fraction={0.5} running className="h-20 w-auto" />
          <p>{t('common.loading')}</p>
          <Button variant="ghost" full={false} onClick={onExit}>{t('common.back')}</Button>
        </div>
      </Centered>
    );
  }
  if (gone) {
    return <Centered><p className="font-display text-2xl text-paper">{t('phase.CLOSED')}</p></Centered>;
  }
  if (!game.room || !game.me) {
    // โหลดห้องไม่สำเร็จ (เน็ต/เซิร์ฟเวอร์) — ไม่ทิ้งให้ค้าง มีทางออกเสมอ
    return (
      <Centered>
        <div className="w-full max-w-sm space-y-4">
          <ErrorBanner error={game.error ?? auth.error} />
          <Button variant="secondary" onClick={onExit}>{t('common.back')}</Button>
        </div>
      </Centered>
    );
  }

  const { phase } = game.room;

  return (
    <GameShell
      title={phase === 'LOBBY' ? <span className="font-display text-xl">{t('app.title')}</span> : <RoomCode code={game.room.code} />}
      aside={phase === 'LOBBY' ? t('phase.LOBBY') : undefined}
      steps={steps}
      current={phase}
    >
      <ErrorBanner error={game.error ?? auth.error} onClose={game.actions.clearError} />
      <Announcer room={game.room} players={game.players} />

      {phase === 'LOBBY' && <LobbyScreen game={game} onExit={onExit} />}
      {phase === 'WORD_SELECT' && <WordSelectScreen game={game} />}
      {phase === 'GUESSING' && <GuessingScreen game={game} />}
      {phase === 'VOTING' && <VotingScreen game={game} />}
      {phase === 'RESULT' && <ResultScreen game={game} onExit={onExit} />}
    </GameShell>
  );
}
