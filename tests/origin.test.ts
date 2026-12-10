import type { IncomingMessage } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { originAllowed } from '../server/origin';

const req = (headers: Record<string, string | string[] | undefined>) =>
  ({ headers }) as unknown as IncomingMessage;

describe('originAllowed', () => {
  it('allows requests without an Origin (non-browser clients)', () => {
    expect(originAllowed(req({ host: '127.0.0.1:4173' }), 'test')).toBe(true);
  });

  it('allows an InstaBox publish Origin when the tunnel rewrites Host to an internal address', () => {
    expect(
      originAllowed(
        req({
          host: '127.0.0.1:4173',
          origin: 'https://8080-agrftdbghopnn3pmb5vtongxny.instabox.tech',
        }),
        'test',
      ),
    ).toBe(true);
  });

  it('allows an Origin matching X-Forwarded-Host', () => {
    expect(
      originAllowed(
        req({
          host: '127.0.0.1:4173',
          'x-forwarded-host': 'family.example',
          origin: 'https://family.example',
        }),
        'test',
      ),
    ).toBe(true);
    expect(
      originAllowed(
        req({
          host: '127.0.0.1:4173',
          'x-forwarded-host': 'proxy.internal, family.example:8443',
          origin: 'https://family.example:8443',
        }),
        'test',
      ),
    ).toBe(true);
  });

  it('allows an Origin matching the Host header', () => {
    expect(
      originAllowed(req({ host: 'family.example', origin: 'https://family.example' }), 'test'),
    ).toBe(true);
  });

  it('rejects malicious cross-origin requests and logs origin/host', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      for (const origin of [
        'https://evil.example',
        'http://8080-abc.instabox.tech',
        'https://instabox.tech',
        'https://foo.instabox.tech.evil.example',
        'https://evilinstabox.tech',
        'null',
        'not a url',
      ]) {
        expect(originAllowed(req({ host: '127.0.0.1:4173', origin }), 'test'), origin).toBe(false);
      }
      const logged = errorSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(logged).toContain('origin=https://evil.example');
      expect(logged).toContain('host=127.0.0.1:4173');
    } finally {
      errorSpy.mockRestore();
    }
  });
});
