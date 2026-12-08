import { useId, type ReactNode } from 'react';
import { useI18n } from '@/lib/i18n';
import { getCategories } from '@/lib/words';
import { TWO_INSIDERS_MIN_PLAYERS, type GameSettings, type PlayStyle } from '@/types/game';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

interface Props {
  settings: GameSettings;
  playerCount: number;
  editable: boolean;                               // host เท่านั้น (โหมดแยกเครื่อง)
  onChange: (patch: Partial<GameSettings>) => unknown;
  showPlayStyle?: boolean;                         // โหมดแยกเครื่องเท่านั้น
}

function Group({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">{label}</p>
      {children}
      {note && <p className="mt-2 text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

/** แถวสวิตช์ — แตะได้ทั้งแถว (สูง 48px) แม้ตัวสวิตช์ของ shadcn จะเล็ก */
function SwitchRow({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <Label htmlFor={id} className="flex min-h-12 cursor-pointer items-center justify-between gap-4 text-base font-normal">
      {label}
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} className="scale-125" />
    </Label>
  );
}

const CHIPS = 'flex-wrap gap-2';

export function SettingsPanel({ settings, playerCount, editable, onChange, showPlayStyle = false }: Props) {
  const { t } = useI18n();
  const categories = getCategories(settings.language);
  const twoAllowed = playerCount >= TWO_INSIDERS_MIN_PLAYERS;
  const locked = !editable;

  return (
    <div className="space-y-6">
      {locked && <p className="text-sm text-muted-foreground">{t('settings.hostOnly')}</p>}

      {showPlayStyle && (
        <Group label={t('settings.playStyle')} note={t(`settings.playStyle.hint.${settings.playStyle ?? 'REMOTE'}`)}>
          <ToggleGroup
            type="single"
            variant="outline"
            size="pill"
            spacing={2}
            className={CHIPS}
            disabled={locked}
            aria-label={t('settings.playStyle')}
            value={settings.playStyle ?? 'REMOTE'}
            onValueChange={(v) => v && onChange({ playStyle: v as PlayStyle })}
          >
            {(['IN_PERSON', 'REMOTE'] as const).map((style) => (
              <ToggleGroupItem key={style} value={style}>{t(`settings.playStyle.${style}`)}</ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Group>
      )}

      <Group label={t('settings.guessingTime')}>
        <ToggleGroup
          type="single"
          variant="outline"
          size="pill"
          spacing={2}
          className={CHIPS}
          disabled={locked}
          aria-label={t('settings.guessingTime')}
          value={String(settings.guessingTimeSec)}
          onValueChange={(v) => v && onChange({ guessingTimeSec: Number(v) })}
        >
          {[180, 300, 420].map((s) => (
            <ToggleGroupItem key={s} value={String(s)}>{t('settings.minutes', { n: s / 60 })}</ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Group>

      <Group label={t('settings.timeoutVoting')}>
        <ToggleGroup
          type="single"
          variant="outline"
          size="pill"
          spacing={2}
          className={CHIPS}
          disabled={locked}
          aria-label={t('settings.timeoutVoting')}
          value={String(settings.timeoutVotingSec ?? 120)}
          onValueChange={(v) => v && onChange({ timeoutVotingSec: Number(v) })}
        >
          {[60, 120, 180].map((s) => (
            <ToggleGroupItem key={s} value={String(s)}>{t('settings.minutes', { n: s / 60 })}</ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Group>

      <Group label={t('settings.insiderCount')} note={twoAllowed ? undefined : t('settings.twoInsiders', { min: TWO_INSIDERS_MIN_PLAYERS })}>
        <ToggleGroup
          type="single"
          variant="outline"
          size="pill"
          spacing={2}
          className={CHIPS}
          disabled={locked}
          aria-label={t('settings.insiderCount')}
          value={String(settings.insiderCount)}
          onValueChange={(v) => v && onChange({ insiderCount: Number(v) as 1 | 2 })}
        >
          <ToggleGroupItem value="1">1</ToggleGroupItem>
          <ToggleGroupItem value="2" disabled={!twoAllowed}>2</ToggleGroupItem>
        </ToggleGroup>
      </Group>

      <div className="divide-y divide-border border-y border-border">
        <SwitchRow label={t('settings.hideInsiderCount')} checked={settings.hideInsiderCount} disabled={locked} onChange={(v) => onChange({ hideInsiderCount: v })} />
        <SwitchRow label={t('settings.manualStartTimer')} checked={settings.manualStartTimer} disabled={locked} onChange={(v) => onChange({ manualStartTimer: v })} />
      </div>

      <Group label={t('settings.categories')}>
        <ToggleGroup
          type="multiple"
          variant="outline"
          size="pill"
          spacing={2}
          className={CHIPS}
          disabled={locked}
          aria-label={t('settings.categories')}
          value={settings.selectedCategories}
          onValueChange={(v) => v.length > 0 && onChange({ selectedCategories: v })}
        >
          {categories.map((c) => (
            <ToggleGroupItem key={c.id} value={c.id}>{c.title}</ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Group>
    </div>
  );
}
