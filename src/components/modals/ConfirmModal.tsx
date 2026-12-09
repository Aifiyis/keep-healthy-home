import { useI18n } from '../../lib/i18n';
type Props = {
  title: string;
  body: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function ConfirmModal({
  title,
  body,
  confirmLabel = 'Remove',
  onCancel,
  onConfirm,
}: Props) {
  const { t } = useI18n();
  return (
    <div className="modal-overlay">
      <section className="modal small-modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{t(title)}</h2>
        <p>{t(body)}</p>
        <div className="two-fields">
          <button className="secondary" onClick={onCancel}>
            {t('Keep it')}
          </button>
          <button className="primary" onClick={onConfirm}>
            {t(confirmLabel)}
          </button>
        </div>
      </section>
    </div>
  );
}
