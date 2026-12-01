import { useState } from 'react';
import type { MultiplayerGame } from '../../hooks/useMultiplayerRoom';
import { useI18n } from '../../lib/i18n';
import { Hourglass } from '../../components/Hourglass';
import { SecretWordField } from '../../components/SecretWordField';
import { ActionBar, Button } from '../../components/kit';
import { pickRandomWord } from '../../lib/words';

// Master: พิมพ์/สุ่มคำบนเครื่องตัวเอง → submit_secret_word
// คนอื่น (รวม Host): เห็นแค่ "รอ X เลือกคำ" — คำไม่เคยผ่านเครื่องคนอื่น
//
// TODO(UI): เก็บคำที่สุ่มไปแล้วในเซสชัน (usedWords) กันซ้ำ
export function WordSelectScreen({ game }: { game: MultiplayerGame }) {
  const { t } = useI18n();
  const { room, isMaster, isHost, master, actions } = game;
  const [word, setWord] = useState('');
  if (!room) return null;

  if (!isMaster) {
    return (
      <>
        <div className="flex flex-1 animate-rise flex-col items-center justify-center gap-4 text-center">
          <Hourglass fraction={1} className="h-28 w-auto opacity-80" />
          <p className="text-sm text-haze">{t('word.waiting')}</p>
          <p className="font-display text-4xl leading-tight">{master?.nickname ?? '…'}</p>
        </div>
        {isHost && (
          <ActionBar>
            <Button variant="ghost" onClick={actions.skipMaster}>{t('word.skipMaster')}</Button>
          </ActionBar>
        )}
      </>
    );
  }

  return (
    <>
      <div className="animate-rise space-y-2">
        <h2 className="font-display text-4xl leading-tight text-sand">{t('word.yourTurn')}</h2>
        <p className="text-haze">{t('word.private')}</p>
      </div>
      <SecretWordField
        value={word}
        onChange={setWord}
        onRandom={() => setWord(pickRandomWord(room.settings.language, room.settings.selectedCategories) ?? '')}
      />
      <ActionBar>
        <Button disabled={!word.trim()} onClick={() => actions.submitSecretWord(word)}>
          {t('word.confirm')}
        </Button>
      </ActionBar>
    </>
  );
}
