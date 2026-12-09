import { useI18n } from '../../lib/i18n';
import { Check, X } from 'lucide-react';

type Props = {
  checkInLabel: string;
  doneSets: number;
  totalSets: number;
  after: number;
  onAfterChange: (score: number) => void;
  energy: number;
  onEnergyChange: (energy: number) => void;
  notes: string;
  onNotesChange: (notes: string) => void;
  onComplete: () => void;
  onClose: () => void;
};

export default function FinishModal({
  checkInLabel,
  doneSets,
  totalSets,
  after,
  onAfterChange,
  energy,
  onEnergyChange,
  notes,
  onNotesChange,
  onComplete,
  onClose,
}: Props) {
  const { t } = useI18n();
  return (
    <div className="modal-overlay">
      <section className="modal" role="dialog" aria-modal="true" aria-label={t('Finish session')}>
        <div className="modal-heading">
          <h2>{t('You showed up.')}</h2>
          <button className="icon-button" aria-label={t('Close finish session')} onClick={onClose}>
            <X />
          </button>
        </div>
        <p>
          {doneSets} {t('of')} {totalSets} {t('sets logged.')}{' '}
          {t(
            doneSets < totalSets
              ? 'Unfinished sets will stay marked as not completed.'
              : 'Take a moment to check how you feel.',
          )}
        </p>
        <div className="two-fields">
          <label>
            {t(checkInLabel)} {t('after · 0–10 discomfort')}
            <select value={after} onChange={(e) => onAfterChange(Number(e.target.value))}>
              {Array.from({ length: 11 }, (_, i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Energy · 1 low, 5 high')}
            <select value={energy} onChange={(e) => onEnergyChange(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </label>
        </div>
        {after > 0 && (
          <div className="notice">
            {t(
              'Noted. If discomfort is higher than before the session, reduce the next one and seek advice if it persists or recurs. Avoid movements that make it worse.',
            )}
          </div>
        )}
        <label>
          {t('Session notes')}
          <textarea
            placeholder={t('How did the weights feel? Any movements to adjust?')}
            maxLength={2000}
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
          />
        </label>
        <button className="primary wide" onClick={onComplete}>
          {t('Save session')} <Check size={18} />
        </button>
      </section>
    </div>
  );
}
