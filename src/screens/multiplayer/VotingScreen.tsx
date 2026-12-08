import { useState } from 'react';
import type { MultiplayerGame } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { CountdownTimer } from '../../components/CountdownTimer';
import { PlayerList } from '../../components/PlayerList';
import { RoleRevealCard } from '../../components/RoleRevealCard';
import { AbstainButton, Badge, TimeUpNote } from '../../components/kit';

const ABSTAIN = 'ABSTAIN'; // สถานะในเครื่องเท่านั้น — ส่งไป server เป็น null

// โหวตได้ทุกคน (รวม Master) — ห้ามโหวตตัวเองและ Master, เปลี่ยนใจได้จนหมดเวลา
// นาฬิกาทรายพลิก: ทรายที่ไหลลงไปตอนทายคำ = เวลาโหวต
export function VotingScreen({ game }: { game: MultiplayerGame }) {
  const { t } = useI18n();
  const { room, players, secret, me, isMaster, remainingMs, votedCount, actions } = game;
  const [myVote, setMyVote] = useState<string | null>(null);
  if (!room || !me) return null;

  // house rule: Master ห้ามโหวต — ตัวนับ "โหวตแล้ว x/y" จึงไม่นับ Master
  const voterTotal = players.filter((player) => player.user_uid !== room.master_uid).length;
  const candidates = players.filter((player) => player.user_uid !== room.master_uid && player.user_uid !== me.user_uid);

  return (
    <>
      <CountdownTimer compact remainingMs={remainingMs} capacityMs={room.settings.guessingTimeSec * 1000} flipped />
      {!room.guesser_uid && <TimeUpNote />}

      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-3xl leading-tight">{t('vote.title')}</h2>
        <p className="shrink-0 text-sm text-haze">{t('vote.progress', { done: votedCount, total: voterTotal })}</p>
      </div>

      {isMaster ? (
        <p className="rounded-2xl border border-border px-4 py-6 text-center text-muted-foreground">{t('vote.masterWaits')}</p>
      ) : (
        <>
      <PlayerList
        items={candidates.map((player) => ({
          id: player.user_uid,
          name: player.nickname,
          badges: player.user_uid === room.guesser_uid ? <Badge tone="sand">{t('vote.guessed')}</Badge> : null,
          selected: myVote === player.user_uid,
          onClick: async () => {
            const previous = myVote;
            setMyVote(player.user_uid);
            if (!(await actions.castVote(player.user_uid))) setMyVote(previous);
          },
        }))}
      />

      <AbstainButton
        selected={myVote === ABSTAIN}
        onClick={async () => {
          const previous = myVote;
          setMyVote(ABSTAIN);
          if (!(await actions.castVote(null))) setMyVote(previous);
        }}
      />
        </>
      )}

      {secret && <div className="pb-safe"><RoleRevealCard compact role={secret.role} word={secret.secret_word} /></div>}
    </>
  );
}
