import { useEffect, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { useLocalGame } from '../../hooks/useLocalGame';
import { useCountdown } from '../../hooks/useCountdown';
import { useI18n } from '../../lib/i18n';
import { pickRandomWord } from '../../lib/words';
import { PlayerList } from '../../components/PlayerList';
import { RoleRevealCard } from '../../components/RoleRevealCard';
import { CountdownTimer } from '../../components/CountdownTimer';
import { SettingsPanel } from '../../components/SettingsPanel';
import { SecretWordField } from '../../components/SecretWordField';
import { GameShell, useRoundSteps } from '../../components/GameShell';
import { Reveal, byRevealOrder, roleTone } from '../../components/Reveal';
import { InsiderMark } from '../../components/InsiderMark';
import { AbstainButton, ActionBar, Badge, Button, ExtendTimeButton, Field, IconButton } from '../../components/kit';
import { MAX_PLAYERS, MIN_PLAYERS, type GameSettings, type Role } from '../../types/game';

export function LocalGame({ onExit }: { onExit: () => void }) {
  const { t } = useI18n();
  const { state, actions, playerName } = useLocalGame();
  const { remainingMs, isExpired } = useCountdown(state.round?.endsAt ?? null);
  const steps = useRoundSteps(true);
  const r = state.round;
  const capacityMs = state.settings.guessingTimeSec * 1000;

  // หมดเวลา → เฉลย (ทั้งช่วงทายคำและช่วงโหวต)
  // เช็ก endsAt จริงด้วย — ตอนเพิ่งเปลี่ยนเฟส isExpired ยังค้างค่าของเฟสก่อนอยู่หนึ่งจังหวะ
  const endsAt = r?.endsAt ?? null;
  const timedOut = isExpired && (state.phase === 'GUESSING' || state.phase === 'VOTING');
  useEffect(() => {
    if (timedOut && endsAt != null && endsAt <= Date.now()) actions.finish();
  }, [timedOut, endsAt, state.phase, actions]);

  return (
    <GameShell
      title={<span className="font-display text-xl">{t('app.title')}</span>}
      aside={state.phase === 'SETUP' ? t('local.setup') : undefined}
      steps={steps}
      current={state.phase}
    >
      {state.phase === 'SETUP' && (
        <Setup
          players={state.players}
          settings={state.settings}
          onAdd={actions.addPlayer}
          onRemove={actions.removePlayer}
          onSettings={actions.updateSettings}
          onStart={actions.startRound}
          onExit={onExit}
        />
      )}

      {state.phase === 'WORD_SELECT' && r && (
        <WordStep
          key={r.masterId}
          name={playerName(r.masterId)}
          onRandom={() => pickRandomWord(state.settings.language, state.settings.selectedCategories, new Set(state.usedWords)) ?? ''}
          onSubmit={actions.submitWord}
          onSkip={actions.skipMaster}
        />
      )}

      {state.phase === 'ROLE_REVEAL' && r && r.roles[r.revealOrder[r.revealIndex]] && (
        <RevealStep
          key={r.revealOrder[r.revealIndex]}
          name={playerName(r.revealOrder[r.revealIndex])}
          role={r.roles[r.revealOrder[r.revealIndex]]}
          word={r.word}
          onNext={actions.nextReveal}
        />
      )}

      {state.phase === 'GUESSING' && r && (
        <GuessStep
          masterName={playerName(r.masterId)}
          started={r.guessStartedAt != null}
          remainingMs={remainingMs}
          capacityMs={Math.max(capacityMs, r.endsAt != null && r.guessStartedAt != null ? r.endsAt - r.guessStartedAt : 0)}
          players={state.players.filter((player) => player.id !== r.masterId)}
          onStart={actions.startTimer}
          extendsUsed={r.extendCount}
          onExtend={actions.extendTime}
          onGuessed={actions.markGuessed}
        />
      )}

      {state.phase === 'VOTING' && r && (
        <VoteStep
          players={state.players}
          masterId={r.masterId}
          guesserId={r.guesserId}
          remainingMs={remainingMs}
          capacityMs={capacityMs}
          onVote={actions.castVote}
          onFinish={actions.finish}
        />
      )}

      {state.phase === 'RESULT' && r && (
        <>
          <Reveal outcome={r.outcome} word={r.word} abstained={Object.values(r.votes).filter((target) => target === null).length} />
          <PlayerList
            items={[...state.players].sort((a, b) => byRevealOrder(r.roles[a.id]) - byRevealOrder(r.roles[b.id])).map((player) => ({
              id: player.id,
              name: player.name,
              tone: roleTone(r.roles[player.id]),
              badges: <Badge tone={roleTone(r.roles[player.id])} icon={r.roles[player.id] === 'INSIDER' ? <InsiderMark className="size-4" /> : undefined}>{t(`role.${r.roles[player.id]}`)}</Badge>,
            }))}
          />
          <ActionBar>
            <Button onClick={actions.startRound}>{t('result.nextRound')}</Button>
            <Button variant="ghost" icon={<ArrowLeft aria-hidden className="size-5" />} onClick={actions.backToSetup}>
              {t('local.setup')}
            </Button>
          </ActionBar>
        </>
      )}
    </GameShell>
  );
}

/** ฉากส่งมือถือ: ชื่อคนถัดไปตัวใหญ่ ให้คนอื่นเห็นจากอีกฝั่งโต๊ะ */
function HandOff({ name, onReady }: { name: string; onReady: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <div className="flex flex-1 animate-rise flex-col items-center justify-center text-center">
        <p className="text-sm text-haze">{t('reveal.handOff')}</p>
        <p className="mt-2 font-display text-5xl leading-tight break-words">{name}</p>
      </div>
      <ActionBar>
        <Button onClick={onReady}>{t('vote.iAm', { name })}</Button>
      </ActionBar>
    </>
  );
}

function Setup({
  players,
  settings,
  onAdd,
  onRemove,
  onSettings,
  onStart,
  onExit,
}: {
  players: { id: string; name: string }[];
  settings: GameSettings;
  onAdd: (name: string) => void;
  onRemove: (id: string) => void;
  onSettings: (patch: Partial<GameSettings>) => void;
  onStart: () => void;
  onExit: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const missing = Math.max(0, MIN_PLAYERS - players.length);

  const add = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (players.some((player) => player.name.toLowerCase() === trimmed.toLowerCase())) {
      setNote(t('local.nameTaken'));
      return;
    }
    if (players.length >= MAX_PLAYERS) {
      setNote(t('local.roomFull'));
      return;
    }
    onAdd(trimmed);
    setName('');
    setNote(null);
  };

  return (
    <>
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <div className="flex items-end gap-2">
          <Field
            label={t('home.nickname')}
            className="flex-1"
            value={name}
            maxLength={20}
            autoComplete="off"
            aria-describedby={note ? 'local-name-note' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" full={false} disabled={!name.trim()}>{t('common.add')}</Button>
        </div>
        {note && <p id="local-name-note" role="status" className="text-sm text-ember">{note}</p>}
      </form>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">{t('lobby.players', { count: players.length, max: MAX_PLAYERS })}</h2>
          {missing > 0 && <p className="text-sm text-haze">{t('lobby.needMore', { min: MIN_PLAYERS })}</p>}
        </div>
        <PlayerList
          placeholders={missing}
          items={players.map((player) => ({
            id: player.id,
            name: player.name,
            action: (
              <IconButton label={t('common.remove', { name: player.name })} onClick={() => onRemove(player.id)}>
                <X aria-hidden className="size-5" />
              </IconButton>
            ),
          }))}
        />
      </section>

      <SettingsPanel settings={settings} playerCount={players.length} editable onChange={onSettings} />

      <ActionBar>
        <Button disabled={missing > 0} onClick={onStart}>{t('lobby.startRound')}</Button>
        <Button variant="ghost" icon={<ArrowLeft aria-hidden className="size-5" />} onClick={onExit}>{t('common.back')}</Button>
      </ActionBar>
    </>
  );
}

function WordStep({
  name,
  onRandom,
  onSubmit,
  onSkip,
}: {
  name: string;
  onRandom: () => string;
  onSubmit: (word: string) => void;
  onSkip: () => void;
}) {
  const { t } = useI18n();
  const [word, setWord] = useState('');
  const [ready, setReady] = useState(false);
  if (!ready) return <HandOff name={name} onReady={() => setReady(true)} />;

  return (
    <>
      <div className="animate-rise space-y-2">
        <h2 className="font-display text-4xl leading-tight text-sand">{t('word.yourTurn')}</h2>
        <p className="text-haze">{t('word.private')}</p>
      </div>
      <SecretWordField value={word} onChange={setWord} onRandom={() => setWord(onRandom())} />
      <ActionBar>
        <Button
          disabled={!word.trim()}
          onClick={() => {
            onSubmit(word);
            setWord('');
          }}
        >
          {t('word.confirm')}
        </Button>
        <Button variant="ghost" onClick={onSkip}>{t('word.skipMaster')}</Button>
      </ActionBar>
    </>
  );
}

function RevealStep({ name, role, word, onNext }: { name: string; role: Role; word: string | null; onNext: () => void }) {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  if (!ready) return <HandOff name={name} onReady={() => setReady(true)} />;

  return (
    <>
      <div className="flex flex-1 flex-col justify-center">
        <RoleRevealCard role={role} word={role === 'INSIDER' ? word : null} />
      </div>
      <ActionBar>
        <Button variant="secondary" onClick={onNext}>{t('reveal.hideAndPass')}</Button>
      </ActionBar>
    </>
  );
}

function GuessStep({
  masterName,
  started,
  remainingMs,
  capacityMs,
  players,
  onStart,
  extendsUsed,
  onExtend,
  onGuessed,
}: {
  masterName: string;
  started: boolean;
  remainingMs: number | null;
  capacityMs: number;
  players: { id: string; name: string }[];
  onStart: () => void;
  extendsUsed: number;
  onExtend: () => void;
  onGuessed: (id: string) => void;
}) {
  const { t } = useI18n();
  const [picking, setPicking] = useState(false);

  if (picking) {
    return (
      <>
        <h2 className="animate-rise font-display text-3xl leading-tight">{t('guess.whoGuessed')}</h2>
        <PlayerList items={players.map((player) => ({ id: player.id, name: player.name, onClick: () => onGuessed(player.id) }))} />
        <ActionBar>
          <Button variant="ghost" onClick={() => setPicking(false)}>{t('common.cancel')}</Button>
        </ActionBar>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-1 flex-col justify-center">
        <CountdownTimer remainingMs={started ? remainingMs : null} capacityMs={capacityMs} label={`Master · ${masterName}`} />
      </div>
      <ActionBar>
        {started ? (
          <>
            <Button onClick={() => setPicking(true)}>{t('guess.markGuessed')}</Button>
            <ExtendTimeButton used={extendsUsed} onExtend={onExtend} />
          </>
        ) : (
          <Button onClick={onStart}>{t('guess.startTimer')}</Button>
        )}
      </ActionBar>
    </>
  );
}

function VoteStep({
  players,
  masterId,
  guesserId,
  remainingMs,
  capacityMs,
  onVote,
  onFinish,
}: {
  players: { id: string; name: string }[];
  masterId: string;
  guesserId: string | null;
  remainingMs: number | null;
  capacityMs: number;
  onVote: (voterId: string, targetId: string | null) => void;
  onFinish: () => void;
}) {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  // house rule: Master ห้ามโหวต → ส่งมือถือเฉพาะคนที่ไม่ใช่ Master
  const voters = players.filter((player) => player.id !== masterId);
  const voter = voters[index];
  const vote = (targetId: string | null) => {
    onVote(voter.id, targetId);
    setIndex((current) => current + 1);
    setReady(false);
  };

  const timer = <CountdownTimer remainingMs={remainingMs} capacityMs={capacityMs} flipped />;

  if (!voter) {
    return (
      <>
        {timer}
        <ActionBar>
          <Button onClick={onFinish}>{t('vote.seeResult')}</Button>
        </ActionBar>
      </>
    );
  }

  if (!ready) {
    return (
      <>
        {index === 0 && timer}
        <HandOff name={voter.name} onReady={() => setReady(true)} />
      </>
    );
  }

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-3xl leading-tight">{t('vote.title')}</h2>
        <p className="shrink-0 text-sm text-haze">{t('vote.progress', { done: index, total: voters.length })}</p>
      </div>
      <PlayerList
        items={players
          .filter((player) => player.id !== voter.id && player.id !== masterId)
          .map((player) => ({
            id: player.id,
            name: player.name,
            badges: player.id === guesserId ? <Badge tone="sand">{t('vote.guessed')}</Badge> : null,
            onClick: () => vote(player.id),
          }))}
      />
      <AbstainButton selected={false} onClick={() => vote(null)} />
    </>
  );
}
