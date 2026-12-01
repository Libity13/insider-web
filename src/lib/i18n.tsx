// i18n แบบเบา ๆ: key แบน "section.key" + ตัวแปร {name}
// locales/th.json คือต้นฉบับ — en.json ต้องมี key ครบ (เช็กด้วย npm run check:data)

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import th from '../data/locales/th.json';
import en from '../data/locales/en.json';
import type { Language } from '../types/game';
import type { ErrorCode } from './errors';

export type MessageKey = keyof typeof th;
type Vars = Record<string, string | number>;

const LOCALES: Record<Language, Record<string, string>> = { th, en };
const LANG_KEY = 'insider.uiLang';

function storedLang(fallback: Language): Language {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'th' || saved === 'en') return saved;
  } catch {
    /* private mode */
  }
  return fallback;
}

export function translate(lang: Language, key: MessageKey, vars?: Vars): string {
  let text = LOCALES[lang][key] ?? LOCALES.th[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v));
  }
  return text;
}

interface I18nValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: MessageKey, vars?: Vars) => string;
  tError: (code: ErrorCode) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children, initial = 'th' }: { children: ReactNode; initial?: Language }) {
  const [lang, setLangState] = useState<Language>(() => storedLang(initial));

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      /* private mode */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      setLang,
      t: (key, vars) => translate(lang, key, vars),
      tError: (code) => translate(lang, `error.${code}` as MessageKey),
    }),
    [lang, setLang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
