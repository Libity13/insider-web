import type { ReactNode } from 'react';

export interface PlayerListItem {
  id: string;
  name: string;
  badges?: ReactNode;   // เช่น มงกุฎ Host, ชื่อบทบาท, ทายถูก
  action?: ReactNode;   // เช่น ปุ่มเตะ / จำนวนโหวต (ห้ามใช้คู่กับ onClick)
  selected?: boolean;
  tone?: 'default' | 'sand' | 'ember';
  onClick?: () => unknown;
}

const LEADING_VOWELS = new Set(['เ', 'แ', 'โ', 'ใ', 'ไ']);

/** ตัวอักษรแรกของชื่อ — ข้ามสระหน้าของไทย (เ แ โ ใ ไ) */
function initial(name: string): string {
  const chars = Array.from(name.trim());
  return (chars.find((c) => !LEADING_VOWELS.has(c)) ?? chars[0] ?? '?').toUpperCase();
}

const TONES = {
  default: 'bg-line/60 text-paper',
  sand: 'bg-sand text-ink',
  ember: 'bg-ember text-ink',
};

export function PlayerList({ items, placeholders = 0 }: { items: PlayerListItem[]; placeholders?: number }) {
  return (
    <ul className="space-y-2">
      {items.map((p, i) => {
        const body = (
          <>
            <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${p.selected ? TONES.sand : TONES[p.tone ?? 'default']}`}>
              {initial(p.name)}
            </span>
            <span className="min-w-0 flex-1 truncate text-left font-medium">{p.name}</span>
            {p.badges}
          </>
        );
        const base = 'flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 animate-rise';
        const style = { animationDelay: `${i * 30}ms` };
        return (
          <li key={p.id}>
            {p.onClick ? (
              <button
                type="button"
                onClick={() => void p.onClick?.()}
                aria-pressed={p.selected}
                style={style}
                className={`${base} cursor-pointer border transition-colors duration-200 ${
                  p.selected ? 'border-sand bg-sand/10' : 'border-edge hover:bg-dusk'
                }`}
              >
                {body}
              </button>
            ) : (
              <div style={style} className={`${base} bg-dusk`}>
                {body}
                {p.action}
              </div>
            )}
          </li>
        );
      })}
      {Array.from({ length: placeholders }, (_, i) => (
        <li key={`empty-${i}`} aria-hidden className="min-h-14 rounded-2xl border border-dashed border-line" />
      ))}
    </ul>
  );
}
