import { useState } from 'react';
import type { MultiplayerGame } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { inPersonAskOrder } from '../../game/seats';
import { RoleRevealCard } from '../../components/RoleRevealCard';
import { InsiderMark } from '../../components/InsiderMark';
import { CountdownTimer } from '../../components/CountdownTimer';
import { PlayerList } from '../../components/PlayerList';
import { ActionBar, Button, ConfirmButton, ExtendTimeButton, extendLevel } from '../../components/kit';

type Mode = { kind: 'main' } | { kind: 'pickGuesser' } | { kind: 'pickSuspect' } | { kind: 'confirm'; uid: string };

// หน้าทายคำ — จัดให้อยู่ในจอเดียวบนมือถือ: นาฬิกาแนวนอน → ตาคนถาม → การ์ดบทบาท → ปุ่มติดล่าง (ไม่เกิน 2 แถว)
//   การ์ดบทบาทสูงเท่าเดิมตอนเปิด + แถบปุ่มเตี้ย → คำปริศนาไม่จมใต้ปุ่มบนจอเล็ก
// house rule "รู้ตัว Insider แล้ว": ชี้ได้ครั้งเดียวต่อตาทั้งวง — มีคนชี้แล้วปุ่มหายทุกเครื่อง (ตรวจสิทธิ์ที่ server)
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
  const canAccuse = !isMaster && timerStarted && accusations.length === 0;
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

  const roleCard = secret && <RoleRevealCard compact role={secret.role} word={secret.secret_word} />;
  // ทดเวลาแล้ว ความจุนาฬิกาทรายโตตาม (ทรายจะได้ไม่ล้น)
  const capacityMs = Math.max(
    room.settings.guessingTimeSec * 1000,
    room.guess_started_at && room.phase_ends_at ? Date.parse(room.phase_ends_at) - Date.parse(room.guess_started_at) : 0,
  );
  // ทดเวลา: Master กดคนเดียว คนอื่นเห็นราคาของครั้งถัดไป จะได้รู้ว่าต้องกินเท่าไหร่ก่อนขอ
  const extendsUsed = room.extend_count ?? 0;
  const nextExtend = extendLevel(extendsUsed);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <CountdownTimer
        compact
        remainingMs={timerStarted ? remainingMs : null}
        capacityMs={capacityMs}
        label={master ? `Master · ${master.nickname}` : undefined}
      />

      {askerUid && (
        <div
          role="status"
          aria-live="polite"
          className={`flex animate-rise items-center justify-center gap-3 rounded-2xl border px-4 py-2 text-center transition-colors ${
            myTurn ? 'border-primary bg-primary/10' : 'border-border'
          }`}
        >
          <div className="min-w-0">
            <p className={myTurn ? 'font-display text-2xl leading-tight text-primary' : 'text-lg leading-snug font-semibold'}>
              {myTurn ? t('turn.yours') : t('turn.other', { name: nameOf(askerUid) })}
            </p>
            {nextUid && nextUid !== askerUid && (
              <p className="truncate text-sm text-muted-foreground">{t('turn.next', { name: nameOf(nextUid) })}</p>
            )}
          </div>
          {isMaster && (
            <Button variant="secondary" full={false} className="h-11 shrink-0 px-3 text-sm" onClick={actions.passQuestion}>
              {t('turn.skip')}
            </Button>
          )}
        </div>
      )}

      {/* โหมดต่อหน้า: แถบลำดับยาวตามจำนวนคน (ถึง 14 ชื่อ) → การ์ดบทบาทต้องมาก่อน ไม่งั้นโดนดันลงใต้ปุ่ม */}
      {roleCard}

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

      {accusations.length > 0 && (
        <ul className="space-y-1 text-center text-sm text-muted-foreground" aria-live="polite">
          {accusations.map((p) => (
            <li key={p.user_uid}>{t('accuse.wrong', { who: p.nickname, target: nameOf(p.accused_uid) })}</li>
          ))}
        </ul>
      )}

      {timerStarted && !isMaster && (
        <p className="text-center text-sm text-muted-foreground">
          {nextExtend
            ? t('extend.ask', { drink: t(`extend.drink.${nextExtend.level}`), sec: nextExtend.sec })
            : t('extend.full')}
        </p>
      )}

      {/* ใช้นาน ๆ ครั้ง และไม่ควรกดพลาด → อยู่ในเนื้อหา ไม่กินที่แถบล่าง */}
      {isHost && (
        <ConfirmButton title={t('common.cancelRound')} confirmLabel={t('common.cancelRound')} onConfirm={actions.cancelRound}>
          {t('common.cancelRound')}
        </ConfirmButton>
      )}

      <ActionBar>
        {myTurn && <Button onClick={actions.passQuestion}>{t('turn.done')}</Button>}
        {isMaster && !timerStarted && <Button onClick={actions.startGuessTimer}>{t('guess.startTimer')}</Button>}
        {isMaster && timerStarted && <Button onClick={() => setMode({ kind: 'pickGuesser' })}>{t('guess.markGuessed')}</Button>}
        {isMaster && timerStarted && <ExtendTimeButton used={extendsUsed} onExtend={actions.extendTime} />}
        {canAccuse && (
          <Button variant="secondary" icon={<InsiderMark className="size-6" />} onClick={() => setMode({ kind: 'pickSuspect' })}>
            {t('accuse.button')}
          </Button>
        )}
      </ActionBar>
    </div>
  );
}
