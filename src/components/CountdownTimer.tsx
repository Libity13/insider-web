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
}

export function CountdownTimer({ remainingMs, capacityMs, label, flipped = false }: Props) {
  const { t } = useI18n();
  const running = remainingMs != null && remainingMs > 0;
  const fraction = remainingMs == null ? 1 : remainingMs / capacityMs;
  const urgent = remainingMs != null && remainingMs < 30_000;

  return (
    <div className="flex flex-col items-center gap-4 py-2">
      <div className={flipped ? 'animate-flip' : undefined}>
        <Hourglass fraction={fraction} running={running} urgent={urgent} className="h-44 w-auto" />
      </div>
      <div className="text-center" role="timer" aria-label={label}>
        {label && <p className="text-sm text-haze">{label}</p>}
        <p className={`font-mono text-5xl tabular-nums transition-colors ${urgent ? 'text-ember' : 'text-paper'}`}>
          {formatMs(remainingMs)}
        </p>
        <p className={`text-sm text-ember transition-opacity ${urgent && running ? 'opacity-100' : 'opacity-0'}`}>
          {t('timer.urgent')}
        </p>
      </div>
    </div>
  );
}
