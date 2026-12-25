import { createContext, useContext } from 'react';
import zhCN from '../locales/zh-CN';
import { MUSCLE_LABELS } from './muscles';
import { PROMOTED_NAME_ZH } from './core-catalog.generated';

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
  if (Object.hasOwn(PROMOTED_NAME_ZH, message)) return english(PROMOTED_NAME_ZH[message], values);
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
  // Stored built-in plan copy joins translated segments with live numbers;
  // translate it segment by segment so it never falls back to English.
  const setsBuild =
    /^Sets build from (\d+) to (\d+) over the plan\. Once you reach the top of the rep range on every set for two sessions, with controlled movement and spare repetitions, use the smallest weight increase\. Never increase weight and sets in the same session\.(.*)$/.exec(
      message,
    );
  if (setsBuild)
    return (
      translate(
        locale,
        'Sets build from {start} to {max} over the plan. Once you reach the top of the rep range on every set for two sessions, with controlled movement and spare repetitions, use the smallest weight increase. Never increase weight and sets in the same session.',
        { start: setsBuild[1], max: setsBuild[2] },
      ) + (setsBuild[3].trim() ? translate(locale, setsBuild[3].trim()) : '')
    );
  const sessionLength = /Sessions fit about (\d+) minutes on (\d+) (days?) a week\./.exec(message);
  if (sessionLength) {
    const translated = translate(
      locale,
      sessionLength[3] === 'day'
        ? 'Sessions fit about {minutes} minutes on {days} day a week.'
        : 'Sessions fit about {minutes} minutes on {days} days a week.',
      { minutes: sessionLength[1], days: sessionLength[2] },
    );
    return translate(locale, message.replace(sessionLength[0], '\u0001')).replace(
      '\u0001',
      translated,
    );
  }
  const care = /Exercises that tend to aggravate (.+) are left out\./.exec(message);
  if (care) {
    const areas = care[1]
      .split(', ')
      .map((area) => {
        const titled = area.charAt(0).toUpperCase() + area.slice(1);
        return zhCN[titled] ?? zhCN[area] ?? area;
      })
      .join('、');
    const translated = translate(locale, 'Exercises that tend to aggravate {areas} are left out.', {
      areas,
    });
    return translate(locale, message.replace(care[0], '\u0001')).replace('\u0001', translated);
  }
  const workout = /^Workout ([A-Za-z0-9]+)$/.exec(message);
  if (workout) return translate(locale, 'Workout {id}', { id: workout[1] });
  const comfort = /^(.+) comfort$/.exec(message);
  if (comfort) return translate(locale, '{area} comfort', { area: translate(locale, comfort[1]) });
  const keepSmall = /^(.+): keep ranges small and stop if it hurts\.$/.exec(message);
  if (keepSmall)
    return translate(locale, '{area}: keep ranges small and stop if it hurts.', {
      area: translate(locale, keepSmall[1]),
    });
  const notImage = /^"(.+)" is not an image\.$/.exec(message);
  if (notImage) return translate(locale, '"{name}" is not an image.', { name: notImage[1] });
  if (message.includes('. ')) {
    const parts = message.split(/(?<=\.) /);
    if (parts.length > 1) {
      const translatedParts = parts.map((part) => translate(locale, part));
      if (translatedParts.some((part, i) => part !== parts[i])) return translatedParts.join('');
    }
  }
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
