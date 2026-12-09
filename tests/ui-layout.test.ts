import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('auth and settings layout', () => {
  it('labels the register password field as set password and login as password', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("t(authMode === 'register' ? 'Set password' : 'Password')");
  });

  it('keeps the remember-device checkbox on one row with its label', () => {
    const css = read('src/styles.css');
    const block = css.match(/\.checkbox-label \{([^}]*)\}/)?.[1] ?? '';
    expect(block).toContain('flex-direction: row');
    expect(block).toContain('align-items: center');
    expect(block).toContain('justify-content: flex-start');
  });

  it('places horizontal language options above the Your data section in settings', () => {
    const settings = read('src/components/modals/SettingsModal.tsx');
    const language = settings.indexOf('<LanguageSelect variant="segmented" />');
    const yourData = settings.indexOf("<h3>{t('Your data')}</h3>");
    expect(language).toBeGreaterThan(-1);
    expect(yourData).toBeGreaterThan(language);
    const css = read('src/styles.css');
    expect(css.match(/\.language-options \{([^}]*)\}/)?.[1]).toContain('flex-direction: row');
  });
});
