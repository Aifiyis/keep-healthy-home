import { isLoopbackHostname } from './local-openai';

export const RELAY_URL_ERROR =
  'Enter an HTTPS OpenAI-compatible API URL, for example https://example.com/v1.';

/** True for loopback, private, link-local, CGNAT, documentation and reserved IPs. */
export function isNonPublicIp(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (ip.includes(':')) {
    // IPv6: loopback, unspecified, link-local fe80::/10, unique-local fc00::/7,
    // documentation 2001:db8::/32, and IPv4-mapped forms of non-public IPv4.
    if (ip === '::1' || ip === '::') return true;
    if (ip.startsWith('::ffff:')) return isNonPublicIp(ip.slice('::ffff:'.length));
    const head = Number.parseInt(ip.split(':')[0] || '0', 16);
    return (
      (head & 0xffc0) === 0xfe80 ||
      (head & 0xfe00) === 0xfc00 ||
      ip.startsWith('2001:db8:') ||
      ip.startsWith('2001:0db8:')
    );
  }
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return false;
  const [a, b, c] = parts.map(Number);
  if (parts.some((part) => Number(part) > 255)) return true;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

const METADATA_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  'instance-data-compute',
]);

function isIpLiteral(hostname: string) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':');
}

/**
 * Resolve a third-party relay base URL (or full Chat Completions URL) to its
 * endpoint, rejecting anything that could reach non-public addresses.
 * HTTPS is required, except plain HTTP to a loopback relay on this machine.
 */
export function relayEndpoint(value: string): string | undefined {
  const raw = value.trim();
  if (!raw || raw.length > 500) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.username || url.password || url.search || url.hash) return undefined;
  const hostname = url.hostname.toLowerCase();
  const loopback = isLoopbackHostname(hostname) || hostname === '::1';
  if (url.protocol === 'http:') {
    if (!loopback) return undefined;
  } else if (url.protocol !== 'https:') {
    return undefined;
  }
  if (!loopback) {
    if (METADATA_HOSTNAMES.has(hostname)) return undefined;
    if (hostname.endsWith('.local') || hostname.endsWith('.internal')) return undefined;
    if (!hostname.includes('.') && !isIpLiteral(hostname)) return undefined;
    if (isIpLiteral(hostname) && isNonPublicIp(hostname)) return undefined;
  }
  if (hostname === 'localhost') url.hostname = '127.0.0.1';
  const base = url.pathname.replace(/\/+$/, '');
  url.pathname = base.endsWith('/chat/completions') ? base : `${base || '/v1'}/chat/completions`;
  return url.href;
}
