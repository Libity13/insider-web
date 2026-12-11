// ชิ้นส่วน UI ของเกม — ประกอบจาก shadcn/ui (components/ui/*) แล้วตั้งค่าให้เหมาะกับมือถือ
// สีมาจากตัวแปร shadcn ซึ่งชี้ไปที่ token นาฬิกาทรายใน index.css
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { LoaderCircle, TimerReset } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import { EXTEND_MAX, EXTEND_SEC } from '@/types/game';
import { Button as UiButton } from '@/components/ui/button';
import { Badge as UiBadge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANT_MAP = {
  primary: { variant: 'default', className: 'hover:bg-primary/85 disabled:border-border disabled:bg-transparent disabled:text-muted-foreground disabled:opacity-100' },
  secondary: { variant: 'outline', className: 'border-input bg-transparent dark:bg-transparent' },
  ghost: { variant: 'ghost', className: 'text-muted-foreground' },
  danger: { variant: 'ghost', className: 'text-destructive hover:bg-destructive/10 hover:text-destructive' },
} as const;

interface ButtonProps extends Omit<ComponentProps<'button'>, 'onClick'> {
  variant?: Variant;
  icon?: ReactNode;
  full?: boolean;
  /** คืน Promise ได้ — ปุ่มจะแสดงสถานะกำลังทำงานและกันกดซ้ำเอง */
  onClick?: () => unknown;
}

export function Button({ variant = 'primary', icon, full = true, onClick, disabled, className, children, ...rest }: ButtonProps) {
  const [pending, setPending] = useState(false);
  const v = VARIANT_MAP[variant];

  const handle = async () => {
    if (!onClick || pending) return;
    const result = onClick();
    if (result instanceof Promise) {
      setPending(true);
      try {
        await result;
      } finally {
        setPending(false);
      }
    }
  };

  return (
    <UiButton
      type="button"
      size="xl"
      variant={v.variant}
      {...rest}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      onClick={onClick ? handle : undefined}
      className={cn(full && 'w-full', v.className, className)}
    >
      {pending ? <LoaderCircle aria-hidden className="animate-spin" /> : icon}
      {children}
    </UiButton>
  );
}

export function IconButton({ label, className, ...rest }: ComponentProps<'button'> & { label: string }) {
  return (
    <UiButton
      type="button"
      size="icon-xl"
      variant="ghost"
      aria-label={label}
      title={label}
      {...rest}
      className={cn('text-muted-foreground', className)}
    />
  );
}

/** ปุ่มที่ย้อนกลับไม่ได้ — ถามยืนยันด้วย AlertDialog ก่อนเสมอ */
export function ConfirmButton({
  title,
  confirmLabel,
  onConfirm,
  children,
  variant = 'danger',
  icon,
  className,
}: {
  title: string;
  confirmLabel: string;
  onConfirm: () => unknown;
  children: ReactNode;
  variant?: Variant;
  icon?: ReactNode;
  className?: string;
}) {
  const { t } = useI18n();

  // AlertDialogAction ปิด dialog เอง แล้วงานรันต่อ — ผล/ข้อผิดพลาดไปแสดงที่หน้าจอหลัก
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant={variant} icon={icon} className={className}>{children}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-3xl border-border bg-card">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg font-semibold">{title}</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col gap-2 sm:flex-col">
          <AlertDialogAction
            size="xl"
            className="w-full bg-destructive text-background hover:bg-destructive/85"
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </AlertDialogAction>
          <AlertDialogCancel size="xl" variant="ghost" className="w-full text-muted-foreground">
            {t('common.cancel')}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Field({
  label,
  trailing,
  className,
  inputClassName,
  ...rest
}: ComponentProps<'input'> & { label: string; trailing?: ReactNode; inputClassName?: string }) {
  const id = useId();
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id} className="font-normal text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-1 rounded-2xl border border-input bg-card pr-1 transition-colors focus-within:border-ring">
        <Input
          id={id}
          {...rest}
          className={cn(
            'h-12 rounded-2xl border-0 bg-transparent px-4 text-base shadow-none focus-visible:ring-0 dark:bg-transparent',
            inputClassName,
          )}
        />
        {trailing}
      </div>
    </div>
  );
}

/** ปุ่มหลักของหน้าจอ ติดล่างจอในระยะนิ้วโป้ง */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-5 mt-auto space-y-2 bg-gradient-to-t from-background from-70% to-transparent px-5 pt-6 pb-safe">
      {children}
    </div>
  );
}

type ExtendLevel = 1 | 2 | 3;

/** เลเวลทดเวลาครั้งถัดไป (house rule) — null = ครบ EXTEND_MAX ครั้งแล้ว */
export function extendLevel(used: number): { level: ExtendLevel; sec: number } | null {
  if (used >= EXTEND_MAX) return null;
  const level = (used + 1) as ExtendLevel;
  return { level, sec: EXTEND_SEC * level };
}

/** ปุ่มทดเวลาของ Master: คนขอกินตามเลเวลก่อน แล้ว Master กดให้ — ครบ 3 ครั้งแล้วปุ่มหาย */
export function ExtendTimeButton({ used, onExtend, className }: { used: number; onExtend: () => unknown; className?: string }) {
  const { t } = useI18n();
  const next = extendLevel(used);
  if (!next) return null;
  return (
    <ConfirmButton
      variant="secondary"
      className={className}
      icon={<TimerReset aria-hidden className="size-5" />}
      title={t('extend.title', { n: next.level, drink: t(`extend.drink.${next.level}`), sec: next.sec })}
      confirmLabel={t('extend.confirm')}
      onConfirm={onExtend}
    >
      {t('extend.button', { sec: next.sec })}
    </ConfirmButton>
  );
}

/** ปุ่มงดออกเสียงใต้รายชื่อโหวต (house rule) — กดแล้วนับว่าโหวตแล้ว แต่ไม่ให้คะแนนใคร */
export function AbstainButton({ selected, onClick }: { selected: boolean; onClick: () => unknown }) {
  const { t } = useI18n();
  return (
    <Button
      variant="secondary"
      aria-pressed={selected}
      onClick={onClick}
      className={cn('border-dashed', selected && 'border-solid border-primary bg-primary/10 text-primary')}
    >
      {t('vote.abstain')}
    </Button>
  );
}

const BADGE_TONES = {
  default: 'border-input text-muted-foreground',
  sand: 'border-primary/50 text-primary',
  ember: 'border-destructive/50 text-destructive',
};

export function Badge({ children, tone = 'default', icon }: { children: ReactNode; tone?: keyof typeof BADGE_TONES; icon?: ReactNode }) {
  return (
    <UiBadge variant="outline" className={cn('h-6 gap-1 px-2.5', BADGE_TONES[tone])}>
      {icon}
      {children}
    </UiBadge>
  );
}
