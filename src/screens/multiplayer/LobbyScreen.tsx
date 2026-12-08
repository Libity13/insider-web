import { useState } from 'react';
import { Check, ChevronDown, Crown, Share2 } from 'lucide-react';
import type { MultiplayerGame } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { PlayerList } from '../../components/PlayerList';
import { SettingsPanel } from '../../components/SettingsPanel';
import { SeatOrderEditor } from '../../components/SeatOrderEditor';
import { effectiveSeatOrder } from '../../game/seats';
import { ActionBar, Badge, Button, ConfirmButton } from '../../components/kit';
import { MAX_PLAYERS, MIN_PLAYERS } from '../../types/game';
import { inviteLink } from './MultiplayerGame';

interface Props {
  game: MultiplayerGame;
  onExit: () => void;
}

// TODO(UI): QR ของลิงก์เชิญ
export function LobbyScreen({ game, onExit }: Props) {
  const { t } = useI18n();
  const { room, players, isHost, actions } = game;
  const [kicking, setKicking] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  if (!room) return null;

  const canStart = players.length >= MIN_PLAYERS;
  const missing = Math.max(0, MIN_PLAYERS - players.length);

  const share = async () => {
    const url = inviteLink(room.code);
    if (navigator.share) {
      await navigator.share({ title: t('app.title'), url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <>
      <section className="animate-rise text-center">
        <p className="text-sm text-haze">{t('lobby.roomCode')}</p>
        <p className="my-1 font-mono text-6xl tracking-[0.25em] text-sand" aria-label={room.code.split('').join(' ')}>
          {room.code}
        </p>
        <Button
          variant="ghost"
          full={false}
          className="mx-auto"
          icon={copied ? <Check aria-hidden className="size-5 text-sand" /> : <Share2 aria-hidden className="size-5" />}
          onClick={share}
        >
          {copied ? t('lobby.copied') : t('lobby.share')}
        </Button>
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">{t('lobby.players', { count: players.length, max: MAX_PLAYERS })}</h2>
          {missing > 0 && <p className="text-sm text-haze">{t('lobby.needMore', { min: MIN_PLAYERS })}</p>}
        </div>
        <PlayerList
          placeholders={missing}
          items={players.map((player) => ({
            id: player.user_uid,
            name: player.nickname,
            badges:
              player.user_uid === room.host_uid ? (
                <Crown aria-label={t('lobby.host')} className="size-4 shrink-0 text-sand" />
              ) : null,
            action:
              isHost && player.user_uid !== room.host_uid ? (
                kicking === player.user_uid ? (
                  <span className="flex shrink-0">
                    <button type="button" className="min-h-11 cursor-pointer px-3 text-sm text-haze" onClick={() => setKicking(null)}>
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      className="min-h-11 cursor-pointer px-3 text-sm font-semibold text-ember"
                      onClick={() => actions.kickPlayer(player.user_uid)}
                    >
                      {t('lobby.confirmKick')}
                    </button>
                  </span>
                ) : (
                  <button type="button" className="min-h-11 shrink-0 cursor-pointer px-3 text-sm text-haze hover:text-paper" onClick={() => setKicking(player.user_uid)}>
                    {t('lobby.kick')}
                  </button>
                )
              ) : null,
          }))}
        />
      </section>

      {room.settings.playStyle === 'IN_PERSON' && players.length > 1 && (
        <SeatOrderEditor
          order={effectiveSeatOrder(room, players)}
          nameOf={(uid) => players.find((p) => p.user_uid === uid)?.nickname ?? '…'}
          editable={isHost}
          onChange={actions.setSeatOrder}
        />
      )}

      <details className="group rounded-2xl border border-line">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-medium">
          <span className="flex items-center gap-2">
            {t('lobby.settings')}
            {!isHost && <Badge>{t('settings.hostOnly')}</Badge>}
          </span>
          <ChevronDown aria-hidden className="size-5 text-haze transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pt-2 pb-5">
          <SettingsPanel settings={room.settings} playerCount={players.length} editable={isHost} onChange={actions.updateSettings} showPlayStyle />
        </div>
      </details>

      <ActionBar>
        {isHost ? (
          <>
            <Button disabled={!canStart} onClick={actions.startRound}>{t('lobby.startRound')}</Button>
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
