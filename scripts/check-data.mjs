// เช็กไฟล์ข้อมูลก่อน commit: npm run check:data
//  - words/*.json: หมวด id ตรงกันทุกภาษา, ไม่มีคำซ้ำ, ไม่มีคำว่าง
//  - locales/*.json: key ครบเท่ากับ th.json

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/data/', import.meta.url)); // .pathname ได้ /c:/... บน Windows
const load = (dir) =>
  Object.fromEntries(
    readdirSync(join(root, dir))
      .filter((f) => f.endsWith('.json'))
      .map((f) => [f.replace('.json', ''), JSON.parse(readFileSync(join(root, dir, f), 'utf8'))]),
  );

const errors = [];

// ---------- words ----------
const words = load('words');
const baseIds = words.th.categories.map((c) => c.id).sort().join(',');
for (const [lang, bank] of Object.entries(words)) {
  if (bank.language !== lang) errors.push(`words/${lang}.json: language field is "${bank.language}"`);
  const ids = bank.categories.map((c) => c.id).sort().join(',');
  if (ids !== baseIds) errors.push(`words/${lang}.json: category ids [${ids}] ≠ th [${baseIds}]`);
  for (const c of bank.categories) {
    const seen = new Set();
    for (const w of c.words) {
      if (!w.trim()) errors.push(`words/${lang}.json: empty word in "${c.id}"`);
      if (w.length > 50) errors.push(`words/${lang}.json: "${w}" longer than 50 chars`);
      if (seen.has(w)) errors.push(`words/${lang}.json: duplicate "${w}" in "${c.id}"`);
      seen.add(w);
    }
  }
}

// ---------- locales ----------
const locales = load('locales');
const baseKeys = Object.keys(locales.th);
for (const [lang, dict] of Object.entries(locales)) {
  const missing = baseKeys.filter((k) => !(k in dict));
  const extra = Object.keys(dict).filter((k) => !baseKeys.includes(k));
  if (missing.length) errors.push(`locales/${lang}.json missing: ${missing.join(', ')}`);
  if (extra.length) errors.push(`locales/${lang}.json extra: ${extra.join(', ')}`);
}

if (errors.length) {
  console.error('✗ data check failed\n  ' + errors.join('\n  '));
  process.exit(1);
}
console.log(`✓ data OK — ${Object.keys(words).length} word banks, ${Object.keys(locales).length} locales`);
