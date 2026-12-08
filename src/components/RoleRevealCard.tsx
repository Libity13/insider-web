import { useState, type KeyboardEvent } from 'react';
import { Eye } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import type { Role } from '../types/game';
import { InsiderMark } from './InsiderMark';

interface Props {
  role: Role;
  word: string | null;
  /** เตี้ยลง — ใช้ระหว่างทายคำ/โหวต ให้ปุ่มกับตาคนถามอยู่ในจอเดียว */
  compact?: boolean;
}

export const ROLE_TEXT: Record<Role, string> = {
  MASTER: 'text-sand',
  INSIDER: 'text-ember',
  COMMON: 'text-paper',
};

/** แตะค้างไว้เพื่อดูบทบาท ปล่อยแล้วซ่อนทันที (กันคนข้าง ๆ เหลือบเห็น) — คีย์บอร์ด: กด Space ค้าง */
export function RoleRevealCard({ role, word, compact = false }: Props) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  const show = () => setVisible(true);
  const hide = () => setVisible(false);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      show();
    }
  };

  return (
    <button
      type="button"
      className={`relative w-full cursor-pointer touch-none select-none overflow-hidden rounded-3xl border text-center ${compact ? 'p-4' : 'p-6'} transition-colors duration-200 ${
        visible ? 'border-line bg-dusk' : 'border-dashed border-edge'
      }`}
      onPointerDown={show}
      onPointerUp={hide}
      onPointerLeave={hide}
      onPointerCancel={hide}
      onKeyDown={onKeyDown}
      onKeyUp={hide}
      onBlur={hide}
      onContextMenu={(e) => e.preventDefault()}
      aria-live="polite"
    >
      <div className={`grid place-items-center ${compact ? 'min-h-20' : 'min-h-36'}`}>
        {visible ? (
          <div className="space-y-3">
            {role === 'INSIDER' && <InsiderMark className={`mx-auto text-ember ${compact ? 'size-10' : 'size-16'}`} />}
            <p className={`font-display text-3xl leading-tight ${ROLE_TEXT[role]}`}>{t(`role.${role}`)}</p>
            {word && (
              <div>
                <p className="text-sm text-haze">{t('result.word')}</p>
                <p className="text-2xl font-semibold text-sand">{word}</p>
              </div>
            )}
            <p className="text-sm text-haze">{t(`role.hint.${role}`)}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 text-haze">
            <Eye aria-hidden className="size-6" />
            <p className="max-w-56 text-sm">{t('reveal.holdToSee')}</p>
          </div>
        )}
      </div>
    </button>
  );
}
