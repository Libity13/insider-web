import { formatMs } from '../hooks/useCountdown';
import { useI18n } from '../lib/i18n';
import { Hourglass } from './Hourglass';

interface Props {
  remainingMs: number | null;
  /** ความจุนาฬิกาทราย = เวลาทายคำทั้งหมด (ใช้ทั้งตอนทายและตอนโหวต) */
  capacityMs: number;
  label?: string;
  /** ตอนเข้าโหวต: พลิกนาฬิกา — ทรายที่ไหลลงไประหว่างทาย กลายเป็นเวลาโหวต */
  flipped?: boolean;
  /** แนวนอน (นาฬิกาทรายซ้าย ตัวเลขขวา) — ประหยัดความสูงจอ ให้ปุ่ม/ตาถามอยู่ในจอเดียว */
  compact?: boolean;
}

export function CountdownTimer({ remainingMs, capacityMs, label, flipped = false, compact = false }: Props) {
  const { t } = useI18n();
  const running = remainingMs != null && remainingMs > 0;
  const fraction = remainingMs == null ? 1 : remainingMs / capacityMs;
  const urgent = remainingMs != null && remainingMs < 30_000;

  return (
    <div className={compact ? 'flex items-center justify-center gap-5' : 'flex flex-col items-center gap-4 py-2'}>
      <div className={flipped ? 'animate-flip' : undefined}>
        <Hourglass fraction={fraction} running={running} urgent={urgent} className={compact ? 'h-24 w-auto' : 'h-44 w-auto'} />
      </div>
      <div className={compact ? 'text-left' : 'text-center'} role="timer" aria-label={label}>
        {label && <p className="text-sm text-haze">{label}</p>}
        <p className={`font-mono tabular-nums transition-colors ${compact ? 'text-4xl' : 'text-5xl'} ${urgent ? 'text-ember' : 'text-paper'}`}>
          {formatMs(remainingMs)}
        </p>
        <p className={`text-sm text-ember transition-opacity ${urgent && running ? 'opacity-100' : 'opacity-0'}`}>
          {t('timer.urgent')}
        </p>
      </div>
    </div>
  );
}
