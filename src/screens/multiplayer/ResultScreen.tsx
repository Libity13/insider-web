import type { MultiplayerGame } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { PlayerList } from '../../components/PlayerList';
import { Reveal, byRevealOrder, roleTone } from '../../components/Reveal';
import { InsiderMark } from '../../components/InsiderMark';
import { ActionBar, Badge, Button, ConfirmButton } from '../../components/kit';

interface Props {
  game: MultiplayerGame;
  onExit: () => void;
}

// TODO(UI): สรุปคะแนนสะสมหลายตา
export function ResultScreen({ game, onExit }: Props) {
  const { t } = useI18n();
  const { room, players, votes, isHost, actions } = game;
  if (!room) return null;

  const voteCount = (uid: string) => votes.filter((vote) => vote.target_uid === uid).length;
  // house rule: ชาวบ้านชี้ตัวถูกระหว่างทายคำ → จบตาทันที + บทลงโทษของวง
  const accuser = players.find((p) => p.accused_correct) ?? null;
  const caught = accuser ? players.find((p) => p.user_uid === accuser.accused_uid) : null;

  return (
    <>
      <Reveal outcome={room.outcome} word={room.revealed_word} abstained={votes.filter((vote) => vote.target_uid === null).length} />

      {accuser && caught && (
        <div role="status" className="animate-rise space-y-1 rounded-2xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-center">
          <p className="font-semibold text-paper">{t('result.accusedRight', { who: accuser.nickname, name: caught.nickname })}</p>
          <p className="text-lg font-semibold text-destructive">{t('result.penalty')}</p>
        </div>
      )}

      <PlayerList
        items={[...players].sort((a, b) => byRevealOrder(a.revealed_role) - byRevealOrder(b.revealed_role)).map((player) => ({
          id: player.user_uid,
          name: player.nickname,
          tone: roleTone(player.revealed_role),
          badges: player.revealed_role ? <Badge tone={roleTone(player.revealed_role)} icon={player.revealed_role === 'INSIDER' ? <InsiderMark className="size-4" /> : undefined}>{t(`role.${player.revealed_role}`)}</Badge> : null,
          action:
            votes.length > 0 ? (
              <span className="w-14 shrink-0 text-right font-mono text-sm text-haze">{t('result.votes', { n: voteCount(player.user_uid) })}</span>
            ) : null,
        }))}
      />

      <ActionBar>
        {isHost ? (
          <>
            <Button onClick={actions.startRound}>{t('result.nextRound')}</Button>
            <ConfirmButton title={t('lobby.confirmDisband')} confirmLabel={t('lobby.disband')} onConfirm={actions.disbandRoom}>
              {t('lobby.disband')}
            </ConfirmButton>
          </>
        ) : (
          <Button
            variant="ghost"
            onClick={async () => {
              await actions.leaveRoom();
              onExit();
            }}
          >
            {t('lobby.leave')}
          </Button>
        )}
      </ActionBar>
    </>
  );
}
