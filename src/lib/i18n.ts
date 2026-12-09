import { createContext, useContext } from 'react';
import zhCN from '../locales/zh-CN';
import { MUSCLE_LABELS } from './muscles';

export type Locale = 'zh-CN' | 'en';
type Values = Record<string, string | number>;
export type Translate = (message: string, values?: Values) => string;
export const LOCALE_KEY = 'hermes-workout:locale';

const muscleNames = new Set<string>(Object.values(MUSCLE_LABELS));

export const english: Translate = (message, values) =>
  values
    ? message.replace(/\{(\w+)\}/g, (token, key: string) => String(values[key] ?? token))
    : message;

export function translate(locale: Locale, message: string, values?: Values): string {
  if (locale === 'en') return english(message, values);
  if (Object.hasOwn(zhCN, message)) return english(zhCN[message], values);
  const targets = message.split(', ');
  if (targets.length > 1 && targets.every((name) => muscleNames.has(name)))
    return targets.map((name) => zhCN[name]).join('、');
  const missing =
    /^No matching exercise for (.+) with the current equipment and limitations\.$/.exec(message);
  if (missing)
    return translate(
      locale,
      'No matching exercise for {muscles} with the current equipment and limitations.',
      {
        muscles: translate(locale, missing[1]),
      },
    );
  const omitted = /^The model left out (.+)\. Try again or use the built-in planner\.$/.exec(
    message,
  );
  if (omitted)
    return translate(
      locale,
      'The model left out {muscles}. Try again or use the built-in planner.',
      {
        muscles: translate(locale, omitted[1]),
      },
    );
  const providerError =
    /^The provider request failed \((\d+)\)\. Check the selected model and your connection\.$/.exec(
      message,
    );
  if (providerError)
    return translate(
      locale,
      'The provider request failed ({status}). Check the selected model and your connection.',
      {
        status: providerError[1],
      },
    );
  return english(message, values);
}

export function loadLocale(): Locale {
  try {
    return localStorage.getItem(LOCALE_KEY) === 'en' ? 'en' : 'zh-CN';
  } catch {
    return 'zh-CN';
  }
}

export const LocaleContext = createContext<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
}>({
  locale: 'zh-CN',
  setLocale: () => {},
  t: (message, values) => translate('zh-CN', message, values),
});

export function useI18n() {
  return useContext(LocaleContext);
}
