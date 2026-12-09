import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLocale, LOCALE_KEY, translate } from '../src/lib/i18n';
import { muscleNames } from '../src/lib/muscles';
import { plannerPrompt } from '../src/lib/ai-planner';

afterEach(() => vi.unstubAllGlobals());

describe('language settings', () => {
  it('defaults to Simplified Chinese and honours a stored English preference', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    expect(loadLocale()).toBe('zh-CN');
    vi.stubGlobal('localStorage', { getItem: (key: string) => (key === LOCALE_KEY ? 'en' : null) });
    expect(loadLocale()).toBe('en');
  });

  it('switches interface labels and preserves unrecognised plan text', () => {
    expect(translate('zh-CN', 'Set password')).toBe('设置密码');
    expect(translate('zh-CN', 'Password')).toBe('密码');
    expect(translate('en', 'Set password')).toBe('Set password');
    expect(translate('zh-CN', 'Settings')).toBe('设置');
    expect(translate('en', 'Settings')).toBe('Settings');
    expect(translate('zh-CN', 'A custom training note')).toBe('A custom training note');
    expect(muscleNames(['back', 'glutes'], (name) => translate('zh-CN', name))).toBe('背部、臀肌');
  });

  it('requests the chosen language without changing catalogue identifiers', () => {
    const profile = {
      experience: 'new',
      goals: [],
      injuries: [],
      equipment: [],
      days: [1],
      minutes: 20,
    } as const;
    const mutableProfile = { ...profile, days: [1], equipment: [], goals: [], injuries: [] };
    for (const [locale, language] of [
      ['zh-CN', 'Simplified Chinese'],
      ['en', 'English'],
    ] as const) {
      const prompt = plannerPrompt(mutableProfile, locale);
      expect(prompt).toContain(`Write all human-facing plan text in ${language}`);
      expect(prompt).toContain('- bridge: Glute bridge');
    }
  });
});
