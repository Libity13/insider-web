// คลังคำศัพท์ — ใช้ฝั่ง client เท่านั้น (ปุ่ม 🎲 ของ Master และโหมดเครื่องเดียว)
// คำไม่เคยถูกส่งเข้า DB จนกว่า Master จะยืนยัน

import th from '../data/words/th.json';
import en from '../data/words/en.json';
import type { Language } from '../types/game';

export interface WordCategory {
  id: string;
  title: string;
  words: string[];
}

export interface WordBank {
  language: Language;
  categories: WordCategory[];
}

const BANKS: Record<Language, WordBank> = {
  th: th as WordBank,
  en: en as WordBank,
};

export const getCategories = (lang: Language): WordCategory[] => BANKS[lang].categories;

export function countWords(lang: Language, categoryIds: readonly string[]): number {
  return getCategories(lang)
    .filter((c) => categoryIds.includes(c.id))
    .reduce((sum, c) => sum + c.words.length, 0);
}

/** สุ่มคำจากหมวดที่เลือก โดยข้ามคำที่ใช้ไปแล้วในเซสชัน (ถ้าคำหมดจะวนกลับมาใช้ได้) */
export function pickRandomWord(
  lang: Language,
  categoryIds: readonly string[],
  usedWords: ReadonlySet<string> = new Set(),
): string | null {
  const pool = getCategories(lang)
    .filter((c) => categoryIds.includes(c.id))
    .flatMap((c) => c.words);
  if (pool.length === 0) return null;

  const fresh = pool.filter((w) => !usedWords.has(w));
  const source = fresh.length > 0 ? fresh : pool;
  return source[Math.floor(Math.random() * source.length)];
}
