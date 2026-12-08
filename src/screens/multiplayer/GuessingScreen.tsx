import { useState } from 'react';
import type { MultiplayerGame } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { inPersonAskOrder } from '../../game/seats';
import { RoleRevealCard } from '../../components/RoleRevealCard';
import { InsiderMark } from '../../components/InsiderMark';
import { CountdownTimer } from '../../components/CountdownTimer';
import { PlayerList } from '../../components/PlayerList';
import { ActionBar, Button, ConfirmButton } from '../../components/kit';

type Mode = { kind: 'main' } | { kind: 'pickGuesser' } | { kind: 'pickSuspect' } | { kind: 'confirm'; uid: string };

// หน้าทายคำ — จัดให้อยู่ในจอเดียวบนมือถือ: นาฬิกาแนวนอน → ตาคนถาม → การ์ดบทบาท → ปุ่มติดล่าง
// house rule "รู้ตัว Insider แล้ว": ชาวบ้านชี้ตัวได้คนละครั้ง (ตรวจสิทธิ์ที่ server)
//   ปุ่มแสดงให้ทุกคนที่ไม่ใช่ Master เหมือนกัน — ถ้าซ่อนจาก Insider หน้าจอจะฟ้องว่าใครเป็น Insider
// ตาคนถาม: REMOTE = สุ่มทุกตา + ปุ่ม "ถามแล้ว" / IN_PERSON = ลำดับที่ Host เรียง ไม่มีปุ่ม
// TODO(UI): เสียงเตือนเมื่อใกล้หมดเวลา
export function GuessingScreen({ game }: { game: MultiplayerGame }) {
  const { t } = useI18n();
  const { room, players, me, secret, isMaster, isHost, master, remainingMs, actions } = game;
  const [mode, setMode] = useState<Mode>({ kind: 'main' });
  if (!room || !me) return null;

  const timerStarted = room.guess_started_at != null;
  const nameOf = (uid: string | null) => players.find((p) => p.user_uid === uid)?.nickname ?? '…';
  const accusations = players.filter((p) => p.accused_uid);
  // ชี้ถูก = จบตาทันที (server) จึงเหลือแต่การชี้ผิดให้แสดงระหว่างทายคำ
  const canAccuse = !isMaster && timerStarted && !me.accused_uid;
  const back = () => setMode({ kind: 'main' });

  const inPerson = room.settings.playStyle === 'IN_PERSON';
  const seatOrder = inPerson ? inPersonAskOrder(room, players) : [];
  const askOrder = inPerson ? [] : room.ask_order ?? [];
  const askerUid = askOrder.length > 0 ? askOrder[room.ask_index % askOrder.length] : null;
  const nextUid = askOrder.length > 1 ? askOrder[(room.ask_index + 1) % askOrder.length] : null;
  const myTurn = askerUid === me.user_uid;

  if (isMaster && mode.kind === 'pickGuesser') {
    return (
      <>
        <h2 className="animate-rise font-display text-3xl leading-tight">{t('guess.whoGuessed')}</h2>
        <PlayerList
          items={players
            .filter((player) => player.user_uid !== room.master_uid)
            .map((player) => ({
              id: player.user_uid,
              name: player.nickname,
              onClick: () => actions.markWordGuessed(player.user_uid),
            }))}
        />
        <ActionBar>
          <Button variant="ghost" onClick={back}>{t('common.cancel')}</Button>
        </ActionBar>
      </>
    );
  }

  if (canAccuse && mode.kind === 'pickSuspect') {
    return (
      <>
        <div className="animate-rise space-y-1">
          <h2 className="font-display text-3xl leading-tight">{t('accuse.pick')}</h2>
          <p className="text-sm text-muted-foreground">{t('accuse.rule')}</p>
        </div>
        <PlayerList
          items={players
            .filter((p) => p.user_uid !== room.master_uid && p.user_uid !== me.user_uid)
            .map((p) => ({ id: p.user_uid, name: p.nickname, onClick: () => setMode({ kind: 'confirm', uid: p.user_uid }) }))}
        />
        <ActionBar>
          <Button variant="ghost" onClick={back}>{t('common.cancel')}</Button>
        </ActionBar>
      </>
    );
  }

  if (canAccuse && mode.kind === 'confirm') {
    return (
      <>
        <div className="flex flex-1 animate-rise flex-col items-center justify-center gap-2 text-center">
          <InsiderMark className="size-12 text-destructive" />
          <p className="font-display text-3xl leading-tight">{t('accuse.confirm', { name: nameOf(mode.uid) })}</p>
          <p className="text-sm text-muted-foreground">{t('accuse.rule')}</p>
        </div>
        <ActionBar>
          <Button
            className="bg-destructive text-background hover:bg-destructive/85"
            onClick={async () => {
              await actions.accuseInsider(mode.uid);
              back();
            }}
          >
            {t('accuse.confirmButton')}
          </Button>
          <Button variant="ghost" onClick={back}>{t('common.cancel')}</Button>
        </ActionBar>
      </>
    );
  }

  return (
    <>
      <CountdownTimer
        compact
        remainingMs={timerStarted ? remainingMs : null}
        capacityMs={room.settings.guessingTimeSec * 1000}
        label={master ? `Master · ${master.nickname}` : undefined}
      />

      {askerUid && (
        <div
          role="status"
          aria-live="polite"
          className={`animate-rise rounded-2xl border px-4 py-3 text-center transition-colors ${
            myTurn ? 'border-primary bg-primary/10' : 'border-border'
          }`}
        >
          <p className={myTurn ? 'font-display text-2xl text-primary' : 'text-lg font-semibold'}>
            {myTurn ? t('turn.yours') : t('turn.other', { name: nameOf(askerUid) })}
          </p>
          {nextUid && nextUid !== askerUid && <p className="text-sm text-muted-foreground">{t('turn.next', { name: nameOf(nextUid) })}</p>}
          {isMaster && (
            <Button variant="ghost" full={false} className="mx-auto mt-1 h-10" onClick={actions.passQuestion}>
              {t('turn.skip')}
            </Button>
          )}
        </div>
      )}

      {inPerson && seatOrder.length > 0 && (
        <section aria-label={t('turn.order')} className="animate-rise rounded-2xl border border-border px-4 py-3">
          <p className="mb-2 text-sm text-muted-foreground">{t('turn.order')}</p>
          <ol className="flex flex-wrap gap-x-3 gap-y-1.5">
            {seatOrder.map((uid, i) => (
              <li key={uid} className={uid === me.user_uid ? 'font-semibold text-primary' : ''}>
                <span className="mr-1 font-mono text-xs text-muted-foreground">{i + 1}</span>
                {nameOf(uid)}
              </li>
            ))}
          </ol>
        </section>
      )}

      {secret && <RoleRevealCard compact role={secret.role} word={secret.secret_word} />}

      {accusations.length > 0 && (
        <ul className="space-y-1 text-center text-sm text-muted-foreground" aria-live="polite">
          {accusations.map((p) => (
            <li key={p.user_uid}>{t('accuse.wrong', { who: p.nickname, target: nameOf(p.accused_uid) })}</li>
          ))}
        </ul>
      )}

      <ActionBar>
        {myTurn && <Button onClick={actions.passQuestion}>{t('turn.done')}</Button>}
        {isMaster && !timerStarted && <Button onClick={actions.startGuessTimer}>{t('guess.startTimer')}</Button>}
        {isMaster && timerStarted && <Button onClick={() => setMode({ kind: 'pickGuesser' })}>{t('guess.markGuessed')}</Button>}
        {canAccuse && (
          <Button variant="secondary" icon={<InsiderMark className="size-6" />} onClick={() => setMode({ kind: 'pickSuspect' })}>
            {t('accuse.button')}
          </Button>
        )}
        {isHost && (
          <ConfirmButton title={t('common.cancelRound')} confirmLabel={t('common.cancelRound')} onConfirm={actions.cancelRound}>
            {t('common.cancelRound')}
          </ConfirmButton>
        )}
      </ActionBar>
    </>
  );
}
