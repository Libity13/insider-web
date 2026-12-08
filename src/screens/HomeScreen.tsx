import { useState, type FormEvent } from 'react';
import { DoorOpen, Plus, Smartphone } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { toGameError, type GameError } from '../lib/errors';
import { ErrorBanner } from '../components/ErrorBanner';
import { InsiderMark } from '../components/InsiderMark';
import { Button, Field } from '../components/kit';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import type { Language } from '../types/game';

interface Props {
  initialCode?: string;                       // จากลิงก์เชิญ ?room=ABCD
  onEnterRoom: (roomId: string) => void;
  onPassAndPlay: () => void;
}

type Mode = 'join' | 'create';
const NICKNAME_KEY = 'insider.nickname';

// แท็บแยก "เข้าห้อง | สร้างห้อง" — แต่ละแท็บมีปุ่มหลักปุ่มเดียว กันกดผิด
// เปิดที่ "เข้าห้อง" เป็นค่าเริ่มต้น (ในวงมีคนสร้างห้องคนเดียว ที่เหลือเข้าห้อง)
const TRIGGER =
  '!h-full rounded-xl text-base font-semibold data-active:bg-primary data-active:text-primary-foreground dark:data-active:border-transparent dark:data-active:bg-primary dark:data-active:text-primary-foreground';

export function HomeScreen({ initialCode = '', onEnterRoom, onPassAndPlay }: Props) {
  const { t, lang, setLang } = useI18n();
  const [nickname, setNickname] = useState(() => localStorage.getItem(NICKNAME_KEY) ?? '');
  const [code, setCode] = useState(initialCode);
  const [mode, setMode] = useState<Mode>('join');
  const [error, setError] = useState<GameError | null>(null);
  const hasName = nickname.trim().length > 0;
  const canJoin = hasName && code.length === 4;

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
  // Enter ทำตามแท็บที่เปิดอยู่เท่านั้น
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'join' ? canJoin : hasName) void (mode === 'join' ? join() : create());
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

      <header className="flex flex-col items-center pt-2 pb-8 text-center">
        <InsiderMark className="mb-3 size-20 text-sand" />
        <h1 className="font-display text-[clamp(2.75rem,13vw,3.75rem)] leading-tight whitespace-nowrap text-paper">{t('app.title')}</h1>
        <p className="mt-2 text-haze">{t('app.subtitle')}</p>
      </header>

      <ErrorBanner error={error} onClose={() => setError(null)} />

      <form onSubmit={onSubmit} className="mt-4 space-y-5">
        <Field
          label={t('home.nickname')}
          maxLength={20}
          autoComplete="nickname"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />

        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)} className="gap-4">
          <TabsList className="grid !h-13 w-full grid-cols-2 rounded-2xl bg-card p-1">
            <TabsTrigger value="join" className={TRIGGER}>
              <DoorOpen aria-hidden className="size-5" />
              {t('home.joinRoom')}
            </TabsTrigger>
            <TabsTrigger value="create" className={TRIGGER}>
              <Plus aria-hidden className="size-5" />
              {t('home.createRoom')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="join" className="space-y-3">
            <Field
              label={t('home.roomCode')}
              maxLength={4}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="ABCD"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              inputClassName="text-center font-mono text-2xl tracking-[0.5em]"
            />
            <p className="text-sm text-haze">{t('home.joinHint')}</p>
            <Button disabled={!canJoin} onClick={join}>{t('home.joinRoom')}</Button>
          </TabsContent>

          <TabsContent value="create" className="space-y-3">
            <p className="rounded-2xl border border-line px-4 py-3 text-haze">{t('home.createHint')}</p>
            <Button disabled={!hasName} onClick={create}>{t('home.createRoom')}</Button>
          </TabsContent>
        </Tabs>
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
