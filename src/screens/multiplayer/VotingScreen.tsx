import { useState } from 'react';
import type { MultiplayerGame } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { CountdownTimer } from '../../components/CountdownTimer';
import { PlayerList } from '../../components/PlayerList';
import { RoleRevealCard } from '../../components/RoleRevealCard';
import { AbstainButton, ActionBar, Badge, Button } from '../../components/kit';

const ABSTAIN = 'ABSTAIN'; // สถานะในเครื่องเท่านั้น — ส่งไป server เป็น null

// โหวตได้ครั้งเดียวต่อตา (house rule): แตะเลือก → กดยืนยัน → เปลี่ยนไม่ได้ — Master ห้ามโหวต, ห้ามโหวตตัวเองและ Master
// นาฬิกาทรายพลิก: ทรายที่ไหลลงไปตอนทายคำ = เวลาโหวต
export function VotingScreen({ game }: { game: MultiplayerGame }) {
  const { t } = useI18n();
  const { room, players, secret, me, isMaster, remainingMs, votedCount, actions } = game;
  const [choice, setChoice] = useState<string | null>(null);
  if (!room || !me) return null;

  // house rule: Master ห้ามโหวต — ตัวนับ "โหวตแล้ว x/y" จึงไม่นับ Master
  const voterTotal = players.filter((player) => player.user_uid !== room.master_uid).length;
  const candidates = players.filter((player) => player.user_uid !== room.master_uid && player.user_uid !== me.user_uid);

  const voted = me.has_voted; // ยึดตาม server — refresh แล้วก็โหวตซ้ำไม่ได้

  return (
    <>
      <CountdownTimer compact remainingMs={remainingMs} capacityMs={room.settings.guessingTimeSec * 1000} flipped />

      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-3xl leading-tight">{t('vote.title')}</h2>
        <p className="shrink-0 text-sm text-haze">{t('vote.progress', { done: votedCount, total: voterTotal })}</p>
      </div>

      {isMaster ? (
        <p className="rounded-2xl border border-border px-4 py-6 text-center text-muted-foreground">{t('vote.masterWaits')}</p>
      ) : (
        <>
          <p className={`text-sm ${voted ? 'font-semibold text-primary' : 'text-muted-foreground'}`} role="status">
            {voted ? t('vote.done') : t('vote.once')}
          </p>
          <PlayerList
            items={candidates.map((player) => ({
              id: player.user_uid,
              name: player.nickname,
              badges: player.user_uid === room.guesser_uid ? <Badge tone="sand">{t('vote.guessed')}</Badge> : null,
              selected: choice === player.user_uid,
              onClick: voted ? undefined : () => setChoice(player.user_uid),
            }))}
          />
          {!voted && <AbstainButton selected={choice === ABSTAIN} onClick={() => setChoice(ABSTAIN)} />}
        </>
      )}

      {secret && <RoleRevealCard compact role={secret.role} word={secret.secret_word} />}

      {!isMaster && !voted ? (
        <ActionBar>
          <Button disabled={!choice} onClick={() => actions.castVote(choice === ABSTAIN ? null : choice)}>
            {t('vote.confirm')}
          </Button>
        </ActionBar>
      ) : (
        <div className="pb-safe" />
      )}
    </>
  );
}
