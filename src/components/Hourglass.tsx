import { useId } from 'react';

interface Props {
  /** ทรายที่เหลือในกระเปาะบน 0–1 */
  fraction: number;
  running?: boolean;
  urgent?: boolean;
  className?: string;
}

// รูปแก้วนาฬิกาทราย คอคอดอยู่ที่ y=80
const GLASS = 'M16 10 H84 C84 42 56 62 53 80 C56 98 84 118 84 150 H16 C16 118 44 98 47 80 C44 62 16 42 16 10 Z';
const DEPTH = 62; // ความสูงทรายเต็มกระเปาะ

export function Hourglass({ fraction, running = false, urgent = false, className = '' }: Props) {
  const clip = useId();
  const f = Math.min(1, Math.max(0, fraction));
  const topSurface = 80 - f * DEPTH;
  const bottomSurface = 150 - (1 - f) * DEPTH;
  const sand = urgent ? 'var(--color-ember)' : 'var(--color-sand)';

  return (
    <svg viewBox="0 0 100 160" className={className} aria-hidden>
      <defs>
        <clipPath id={clip}>
          <path d={GLASS} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect x="0" y={topSurface} width="100" height={80 - topSurface} fill={sand} style={{ transition: 'y 0.3s linear, height 0.3s linear, fill 0.4s' }} />
        <rect x="0" y={bottomSurface} width="100" height={150 - bottomSurface} fill={sand} opacity="0.85" style={{ transition: 'y 0.3s linear, height 0.3s linear, fill 0.4s' }} />
      </g>
      {running && f > 0.002 && (
        <line x1="50" y1="80" x2="50" y2={bottomSurface} stroke={sand} strokeWidth="1.6" className="sand-stream" />
      )}
      <path d={GLASS} fill="none" stroke="var(--color-paper)" strokeOpacity="0.35" strokeWidth="1.5" />
      <rect x="8" y="3" width="84" height="7" rx="3.5" fill="var(--color-line)" />
      <rect x="8" y="150" width="84" height="7" rx="3.5" fill="var(--color-line)" />
    </svg>
  );
}
