import type { ReactNode } from 'react';
import { useI18n, type MessageKey } from '../lib/i18n';

export interface Step {
  key: string;
  label: string;
}

/** กรอบหน้าจอระหว่างเกม: แถบบน + ลำดับขั้นของตา + เนื้อหา */
export function GameShell({
  title,
  aside,
  steps,
  current,
  children,
}: {
  title: ReactNode;
  aside?: ReactNode;
  steps?: Step[];
  current?: string;
  children: ReactNode;
}) {
  const index = steps?.findIndex((s) => s.key === current) ?? -1;
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-safe">
      <header className="flex min-h-12 items-center justify-between gap-3">
        {title}
        {aside && <span className="text-sm text-haze">{aside}</span>}
      </header>
      {steps && index >= 0 && (
        <ol className="mt-3 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}>
          {steps.map((s, i) => (
            <li key={s.key} aria-current={i === index ? 'step' : undefined}>
              <span className={`block h-1 rounded-full transition-colors duration-500 ${i <= index ? 'bg-sand' : 'bg-line'}`} />
              <span className={`mt-1.5 block truncate text-xs ${i === index ? 'text-paper' : 'text-haze'}`}>{s.label}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-1 flex-col gap-6 pt-6">{children}</div>
    </div>
  );
}

const ROUND_STEPS: { key: string; label: MessageKey }[] = [
  { key: 'WORD_SELECT', label: 'step.word' },
  { key: 'GUESSING', label: 'phase.GUESSING' },
  { key: 'VOTING', label: 'step.vote' },
  { key: 'RESULT', label: 'phase.RESULT' },
];

/** ลำดับขั้นของหนึ่งตา — โหมดเครื่องเดียวมีขั้น "ดูบทบาท" เพิ่ม */
export function useRoundSteps(withReveal = false): Step[] {
  const { t } = useI18n();
  const steps = withReveal
    ? [ROUND_STEPS[0], { key: 'ROLE_REVEAL', label: 'local.roleReveal' as MessageKey }, ...ROUND_STEPS.slice(1)]
    : ROUND_STEPS;
  return steps.map((s) => ({ key: s.key, label: t(s.label) }));
}
