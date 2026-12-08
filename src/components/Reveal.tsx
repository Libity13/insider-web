import { useI18n } from '../lib/i18n';
import type { Outcome, Role } from '../types/game';

const OUTCOME_TEXT: Record<Outcome, string> = {
  INSIDER_CAUGHT: 'text-sand',
  INSIDER_WINS: 'text-ember',
  NOT_GUESSED: 'text-haze',
};

/** หน้าเฉลย: Insider ขึ้นก่อน (คนอยากรู้ที่สุด ไม่จมใต้ปุ่มบนจอเล็ก) แล้ว Master แล้วชาวบ้าน — sort คงลำดับเดิมในกลุ่มเดียวกัน */
const REVEAL_ORDER: Record<Role, number> = { INSIDER: 0, MASTER: 1, COMMON: 2 };
export const byRevealOrder = (role: Role | null | undefined) => (role ? REVEAL_ORDER[role] : 3);

export const roleTone = (role: Role | null | undefined): 'sand' | 'ember' | 'default' =>
  role === 'MASTER' ? 'sand' : role === 'INSIDER' ? 'ember' : 'default';

/** เฉลยท้ายตา: คำปริศนาเป็นตัวเอก ผลแพ้ชนะอยู่ใต้คำ */
export function Reveal({ outcome, word, abstained = 0 }: { outcome: Outcome | null; word: string | null; abstained?: number }) {
  const { t } = useI18n();
  return (
    <section className="animate-rise py-4 text-center">
      <p className="text-sm text-haze">{t('result.word')}</p>
      <p className="my-2 font-display text-5xl leading-tight break-words text-paper">{word}</p>
      {outcome && <p className={`mx-auto max-w-72 text-lg font-semibold ${OUTCOME_TEXT[outcome]}`}>{t(`result.${outcome}`)}</p>}
      {abstained > 0 && <p className="mt-1 text-sm text-muted-foreground">{t('result.abstained', { n: abstained })}</p>}
    </section>
  );
}
