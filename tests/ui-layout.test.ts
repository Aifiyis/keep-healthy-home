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

  it('keeps the setup header language select horizontal, small and vertically centred', () => {
    const css = read('src/styles.css');
    const block = css.match(/\.language-select \{([^}]*)\}/)?.[1] ?? '';
    expect(block).toContain('flex-direction: row');
    expect(block).toContain('align-items: center');
    expect(block).toContain('font-size: 12px');
    expect(css.match(/\.language-select select \{([^}]*)\}/)?.[1]).toContain('font-size: 12px');
    const setupCss = read('src/components/setup/setup.css');
    expect(setupCss.match(/\.setup-top-inner \{([^}]*)\}/)?.[1]).toContain('align-items: center');
    expect(setupCss).toContain('.setup-top-inner .language-select');
  });

  it('brands user-visible copy as KEEP HEALTHY and notes the built-in planner needs no AI setup', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('KEEP HEALTHY<span');
    expect(app).not.toContain('HERMES');
    const wizard = read('src/components/setup/SetupWizard.tsx');
    expect(wizard).toContain("t('KEEP HEALTHY · STEP')");
    expect(wizard).toContain("t('Use the built-in planner (no AI setup needed)')");
    expect(wizard).not.toContain('Hermes');
    const zh = read('src/locales/zh-CN.ts');
    expect(zh).toContain("'使用内置规划器（无需AI配置）'");
    expect(zh).not.toContain('Hermes');
    expect(read('index.html')).toContain('<title>Keep Healthy');
  });
});
