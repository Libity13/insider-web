import { CircleAlert, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import type { GameError } from '../lib/errors';

export function ErrorBanner({ error, onClose }: { error: GameError | null; onClose?: () => void }) {
  const { t, tError } = useI18n();
  if (!error) return null;
  return (
    <div role="alert" className="flex animate-rise items-center gap-3 rounded-2xl border border-ember/40 bg-ember/10 py-1 pr-1 pl-4 text-paper">
      <CircleAlert aria-hidden className="size-5 shrink-0 text-ember" />
      <span className="flex-1 py-2 text-sm">{tError(error.code)}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-haze hover:text-paper"
        >
          <X aria-hidden className="size-5" />
        </button>
      )}
    </div>
  );
}
