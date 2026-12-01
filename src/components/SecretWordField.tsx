import { useState } from 'react';
import { Dices, Eye, EyeOff } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { Field, IconButton } from './kit';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onRandom: () => void;
}

export function SecretWordField({ value, onChange, onRandom }: Props) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);

  return (
    <Field
      label={t('word.input')}
      value={value}
      maxLength={50}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
      inputClassName={show ? '' : 'conceal'}
      trailing={
        <>
          <IconButton label={show ? t('common.hideWord') : t('common.showWord')} onClick={() => setShow((open) => !open)}>
            {show ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
          </IconButton>
          <IconButton label={t('word.random')} onClick={onRandom}>
            <Dices aria-hidden className="size-5" />
          </IconButton>
        </>
      }
    />
  );
}
