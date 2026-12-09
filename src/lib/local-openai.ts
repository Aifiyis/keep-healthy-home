export const LOCAL_OPENAI_URL_ERROR =
  'Enter a local OpenAI API URL, for example http://127.0.0.1:3000/v1.';

export function isLoopbackHostname(hostname: string) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

/** Resolve a local base URL or a full OpenAI Chat Completions URL. */
export function localOpenAiEndpoint(value: string) {
  const raw = value.trim();
  if (!raw || raw.length > 500) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    !isLoopbackHostname(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    return undefined;

  // Pin localhost to a numeric loopback address so forwarding cannot depend on DNS.
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  const base = url.pathname.replace(/\/+$/, '');
  url.pathname = base.endsWith('/chat/completions') ? base : `${base || '/v1'}/chat/completions`;
  return url.href;
}
