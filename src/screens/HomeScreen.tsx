import { useState, type FormEvent } from 'react';
import { Smartphone } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { toGameError, type GameError } from '../lib/errors';
import { ErrorBanner } from '../components/ErrorBanner';
import { Hourglass } from '../components/Hourglass';
import { Button, Field } from '../components/kit';
import type { Language } from '../types/game';

interface Props {
  initialCode?: string;                       // จากลิงก์เชิญ ?room=ABCD
  onEnterRoom: (roomId: string) => void;
  onPassAndPlay: () => void;
}

const NICKNAME_KEY = 'insider.nickname';

export function HomeScreen({ initialCode = '', onEnterRoom, onPassAndPlay }: Props) {
  const { t, lang, setLang } = useI18n();
  const [nickname, setNickname] = useState(() => localStorage.getItem(NICKNAME_KEY) ?? '');
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<GameError | null>(null);
  const hasName = nickname.trim().length > 0;

  const withSession = async (fn: (api: typeof import('../lib/rpc')['rpc']) => Promise<string>) => {
    setError(null);
    try {
      localStorage.setItem(NICKNAME_KEY, nickname.trim());
      // โหลด Supabase เฉพาะตอนกดสร้าง/เข้าห้อง
      const [{ ensureAnonymousSession }, { rpc }] = await Promise.all([import('../lib/supabase'), import('../lib/rpc')]);
      await ensureAnonymousSession();
      onEnterRoom(await fn(rpc));
    } catch (e) {
      setError(toGameError(e));
    }
  };

  const create = () => withSession(async (rpc) => (await rpc.createRoom(nickname)).room_id);
  const join = () => withSession((rpc) => rpc.joinRoom(code, nickname));
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!hasName) return;
    void (code.length === 4 ? join() : create());
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-safe pb-safe">
      <nav className="flex justify-end" aria-label={t('home.uiLanguage')}>
        {(['th', 'en'] as Language[]).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
            className={`min-h-11 min-w-11 cursor-pointer px-2 font-mono text-sm uppercase ${lang === l ? 'text-sand' : 'text-haze hover:text-paper'}`}
          >
            {l}
          </button>
        ))}
      </nav>

      <header className="flex flex-col items-center pt-6 pb-10 text-center">
        <Hourglass fraction={0.62} className="mb-6 h-24 w-auto" />
        <h1 className="font-display text-6xl leading-tight text-paper">{t('app.title')}</h1>
        <p className="mt-2 text-haze">{t('app.subtitle')}</p>
      </header>

      <ErrorBanner error={error} onClose={() => setError(null)} />

      <form onSubmit={onSubmit} className="mt-4 space-y-4">
        <Field
          label={t('home.nickname')}
          maxLength={20}
          autoComplete="nickname"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
        <Button disabled={!hasName} onClick={create}>{t('home.createRoom')}</Button>

        <div className="flex items-center gap-3 py-1 text-sm text-haze" aria-hidden>
          <span className="h-px flex-1 bg-line" />
          {t('home.or')}
          <span className="h-px flex-1 bg-line" />
        </div>

        <div className="flex items-end gap-2">
          <Field
            label={t('home.roomCode')}
            className="w-36"
            maxLength={4}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.3em' }}
          />
          <Button variant="secondary" className="flex-1" disabled={!hasName || code.length !== 4} onClick={join}>
            {t('home.joinRoom')}
          </Button>
        </div>
        <button type="submit" hidden />
      </form>

      <div className="mt-6 mb-10">
        <Button variant="ghost" icon={<Smartphone aria-hidden className="size-5" />} onClick={onPassAndPlay}>
          {t('home.passAndPlay')}
        </Button>
        <p className="text-center text-sm text-haze">{t('home.passAndPlayHint')}</p>
      </div>

      <ol className="mt-auto space-y-3 border-t border-line pt-6 text-sm text-haze">
        {(['home.step1', 'home.step2', 'home.step3'] as const).map((k, i) => (
          <li key={k} className="flex gap-3">
            <span className="font-mono text-sand">{i + 1}</span>
            <span>{t(k)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
