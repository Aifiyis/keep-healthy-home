import type { IncomingMessage } from 'node:http';

/**
 * Same-site check for the relay endpoints.
 *
 * Behind the InstaBox publish tunnel the server sees an internal Host
 * header while the browser sends the public *.instabox.tech Origin, so a
 * strict Origin === Host comparison rejects every real browser request
 * (registration failed with 403 while header-less local curl tests passed).
 * Allow the request when the Origin host matches the Host or
 * X-Forwarded-Host header, or when it is an https InstaBox publish domain.
 * Everything else cross-origin is still rejected; these endpoints use
 * Bearer headers (not cookies) plus a JSON content-type requirement, so
 * the remaining CSRF surface is minimal. Requests without an Origin
 * (non-browser clients) are allowed.
 */
export function originAllowed(req: IncomingMessage, label: string): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;

  let url: URL | null;
  try {
    url = new URL(origin);
  } catch {
    url = null;
  }

  if (url && (url.protocol === 'http:' || url.protocol === 'https:')) {
    const originHost = url.host.toLowerCase();
    const candidates = [req.headers.host, req.headers['x-forwarded-host']]
      .flatMap((value) => (Array.isArray(value) ? value : [value]))
      .flatMap((value) => (value ? value.split(',') : []))
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
    if (candidates.includes(originHost)) return true;
    if (url.protocol === 'https:' && url.hostname.toLowerCase().endsWith('.instabox.tech'))
      return true;
  }

  console.error(
    `[${label}] rejected cross-origin request origin=${logValue(origin)} ` +
      `host=${logValue(req.headers.host)} ` +
      `x-forwarded-host=${logValue(req.headers['x-forwarded-host'])}`,
  );
  return false;
}

/** Header values for logs: single line, bounded, no control characters. */
function logValue(value: string | string[] | undefined): string {
  if (!value) return '-';
  const text = Array.isArray(value) ? value.join(',') : value;
  return text.replace(/[^\x20-\x7e]/g, '?').slice(0, 200);
}
