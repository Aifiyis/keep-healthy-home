import { lookup } from 'node:dns/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  isLoopbackHostname,
  LOCAL_OPENAI_URL_ERROR,
  localOpenAiEndpoint,
} from '../src/lib/local-openai.ts';
import { isNonPublicIp, RELAY_URL_ERROR, relayEndpoint } from '../src/lib/relay-url.ts';

const endpoints = {
  openai: 'https://api.openai.com/v1/chat/completions',
  google: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
} as const;

const maxBytes = 10 * 1024 * 1024;
const maxResponseBytes = 2 * 1024 * 1024;

export type PlannerRelayDeps = {
  fetchImpl?: typeof fetch;
  lookupImpl?: (hostname: string) => Promise<{ address: string }[]>;
};

async function relay(req: IncomingMessage, res: ServerResponse, deps: PlannerRelayDeps = {}) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  const reply = (status: number, body: unknown) => {
    if (res.destroyed) return;
    res.statusCode = status;
    res.end(JSON.stringify(body));
  };

  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });
  const origin = req.headers.origin;
  if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`)
    return reply(403, { error: 'Use the planner from the same site.' });
  if (req.headers['content-type'] !== 'application/json')
    return reply(415, { error: 'Expected JSON.' });

  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ') || authorization.length < 8)
    return reply(401, { error: 'An API key is required.' });

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const data = Buffer.from(chunk);
    size += data.length;
    if (size > maxBytes) return reply(413, { error: 'Request is too large.' });
    chunks.push(data);
  }

  let body: { provider?: string; model?: string; messages?: unknown[]; apiUrl?: unknown } | null;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return reply(400, { error: 'Invalid JSON.' });
  }
  if (
    !body ||
    typeof body.provider !== 'string' ||
    (body.provider !== 'openai-local' &&
      body.provider !== 'relay' &&
      !Object.hasOwn(endpoints, body.provider)) ||
    typeof body.model !== 'string' ||
    !body.model.trim() ||
    body.model.length > 160 ||
    !Array.isArray(body.messages) ||
    body.messages.length !== 2
  )
    return reply(400, { error: 'Choose a supported provider and model.' });

  const provider = body.provider as keyof typeof endpoints | 'openai-local' | 'relay';
  let endpoint: string | undefined;
  if (provider === 'openai-local') {
    const host = req.headers.host?.replace(/:\d+$/, '').toLowerCase() ?? '';
    const peer = req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '';
    if (!isLoopbackHostname(host) || !['127.0.0.1', '::1'].includes(peer))
      return reply(403, { error: 'Open Hermes at a loopback address to use the local proxy.' });
    endpoint = typeof body.apiUrl === 'string' ? localOpenAiEndpoint(body.apiUrl) : undefined;
    if (!endpoint) return reply(400, { error: LOCAL_OPENAI_URL_ERROR });
  } else if (provider === 'relay') {
    endpoint = typeof body.apiUrl === 'string' ? relayEndpoint(body.apiUrl) : undefined;
    if (!endpoint) return reply(400, { error: RELAY_URL_ERROR });
    // DNS-rebinding guard: a public hostname must not resolve to a
    // non-public address. Loopback and IP literals were checked already.
    const { hostname } = new URL(endpoint);
    const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':');
    if (!isLoopbackHostname(hostname) && hostname !== '::1' && !isIp) {
      try {
        const addresses = await (
          deps.lookupImpl ?? ((host: string) => lookup(host, { all: true, verbatim: true }))
        )(hostname);
        if (!addresses.length || addresses.some(({ address }) => isNonPublicIp(address)))
          return reply(400, { error: RELAY_URL_ERROR });
      } catch {
        return reply(502, { error: 'Could not reach the model provider.' });
      }
    }
  } else {
    endpoint = endpoints[provider];
  }

  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const tokenLimit =
    provider === 'openai' || provider === 'openai-local'
      ? { max_completion_tokens: 8192 }
      : { max_tokens: 8192 };
  try {
    const upstream = await (deps.fetchImpl ?? fetch)(endpoint, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: body.model,
        messages: body.messages,
        response_format: { type: 'json_object' },
        ...tokenLimit,
        ...(provider === 'deepseek' ? { thinking: { type: 'disabled' } } : {}),
        ...(provider === 'qwen' ? { enable_thinking: false } : {}),
      }),
      redirect: 'error',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(110_000)]),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return reply(upstream.status, { error: 'The model provider rejected the request.' });
    }
    const text = await upstream.text();
    if (text.length > maxResponseBytes)
      return reply(502, { error: 'The model provider response was too large.' });
    const result = JSON.parse(text) as {
      choices?: { finish_reason?: string; message?: { content?: string } }[];
    };
    const choice = result.choices?.[0];
    return reply(200, { content: choice?.message?.content, finishReason: choice?.finish_reason });
  } catch {
    return reply(502, { error: 'Could not reach the model provider.' });
  }
}

export function createPlannerHandler(deps: PlannerRelayDeps = {}) {
  return (req: IncomingMessage, res: ServerResponse) => {
    void relay(req, res, deps).catch(() => {
      if (res.destroyed || res.writableEnded) return;
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Could not read the planner request.' }));
    });
  };
}

export function plannerRelay(): Plugin {
  const handler = createPlannerHandler();
  return {
    name: 'hermes-planner-relay',
    configureServer(server) {
      server.middlewares.use('/api/plan', handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/plan', handler);
    },
  };
}
