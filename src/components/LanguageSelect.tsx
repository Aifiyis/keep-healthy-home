import { useI18n, type Locale } from '../lib/i18n';

const OPTIONS: { value: Locale; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
];

export default function LanguageSelect({
  variant = 'select',
}: {
  variant?: 'select' | 'segmented';
}) {
  const { locale, setLocale, t } = useI18n();
  if (variant === 'segmented')
    return (
      <div className="language-setting">
        <span>{t('Language')}</span>
        <div className="language-options" role="group" aria-label={t('Language')}>
          {OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              lang={option.value}
              aria-pressed={locale === option.value}
              className={locale === option.value ? 'active' : undefined}
              onClick={() => setLocale(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    );
  return (
    <label className="language-select">
      <span>{t('Language')}</span>
      <select
        aria-label={t('Language')}
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value} lang={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
