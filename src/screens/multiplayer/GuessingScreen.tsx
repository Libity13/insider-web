import { useState } from 'react';
import type { MultiplayerGame } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { RoleRevealCard } from '../../components/RoleRevealCard';
import { CountdownTimer } from '../../components/CountdownTimer';
import { PlayerList } from '../../components/PlayerList';
import { ActionBar, Button, ConfirmButton } from '../../components/kit';

// TODO(UI): เสียงเตือนเมื่อใกล้หมดเวลา
export function GuessingScreen({ game }: { game: MultiplayerGame }) {
  const { t } = useI18n();
  const { room, players, secret, isMaster, isHost, master, remainingMs, actions } = game;
  const [picking, setPicking] = useState(false);
  if (!room) return null;

  const timerStarted = room.guess_started_at != null;

  if (isMaster && picking) {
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
          <Button variant="ghost" onClick={() => setPicking(false)}>{t('common.cancel')}</Button>
        </ActionBar>
      </>
    );
  }

  return (
    <>
      {secret && <RoleRevealCard role={secret.role} word={secret.secret_word} />}

      <CountdownTimer
        remainingMs={timerStarted ? remainingMs : null}
        capacityMs={room.settings.guessingTimeSec * 1000}
        label={master ? `Master · ${master.nickname}` : undefined}
      />

      <ActionBar>
        {isMaster && !timerStarted && <Button onClick={actions.startGuessTimer}>{t('guess.startTimer')}</Button>}
        {isMaster && timerStarted && <Button onClick={() => setPicking(true)}>{t('guess.markGuessed')}</Button>}
        {isHost && (
          <ConfirmButton title={t('common.cancelRound')} confirmLabel={t('common.cancelRound')} onConfirm={actions.cancelRound}>
            {t('common.cancelRound')}
          </ConfirmButton>
        )}
      </ActionBar>
    </>
  );
}
