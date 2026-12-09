import { useEffect, useState, type ReactNode } from 'react';
import { LOCALE_KEY, LocaleContext, loadLocale, translate, type Translate } from '../lib/i18n';

export default function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(loadLocale);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = translate(locale, 'Hermes Workout · A little stronger, every week');
    try {
      localStorage.setItem(LOCALE_KEY, locale);
    } catch {
      // The current selection still applies when browser storage is unavailable.
    }
  }, [locale]);
  const t: Translate = (message, values) => translate(locale, message, values);
  return (
    <LocaleContext.Provider value={{ locale, setLocale, t }}>{children}</LocaleContext.Provider>
  );
}
