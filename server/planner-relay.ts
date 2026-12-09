import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  isLoopbackHostname,
  LOCAL_OPENAI_URL_ERROR,
  localOpenAiEndpoint,
} from '../src/lib/local-openai.ts';

const endpoints = {
  openai: 'https://api.openai.com/v1/chat/completions',
  google: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
} as const;

const maxBytes = 10 * 1024 * 1024;

async function relay(req: IncomingMessage, res: ServerResponse) {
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
    (body.provider !== 'openai-local' && !Object.hasOwn(endpoints, body.provider)) ||
    typeof body.model !== 'string' ||
    !body.model.trim() ||
    body.model.length > 160 ||
    !Array.isArray(body.messages) ||
    body.messages.length !== 2
  )
    return reply(400, { error: 'Choose a supported provider and model.' });

  const provider = body.provider as keyof typeof endpoints | 'openai-local';
  let endpoint: string | undefined;
  if (provider === 'openai-local') {
    const host = req.headers.host?.replace(/:\d+$/, '').toLowerCase() ?? '';
    const peer = req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '';
    if (!isLoopbackHostname(host) || !['127.0.0.1', '::1'].includes(peer))
      return reply(403, { error: 'Open Hermes at a loopback address to use the local proxy.' });
    endpoint = typeof body.apiUrl === 'string' ? localOpenAiEndpoint(body.apiUrl) : undefined;
    if (!endpoint) return reply(400, { error: LOCAL_OPENAI_URL_ERROR });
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
    const upstream = await fetch(endpoint, {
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
    const result = (await upstream.json()) as {
      choices?: { finish_reason?: string; message?: { content?: string } }[];
    };
    const choice = result.choices?.[0];
    return reply(200, { content: choice?.message?.content, finishReason: choice?.finish_reason });
  } catch {
    return reply(502, { error: 'Could not reach the model provider.' });
  }
}

export function plannerRelay(): Plugin {
  const handler = (req: IncomingMessage, res: ServerResponse) => {
    void relay(req, res).catch(() => {
      if (res.destroyed || res.writableEnded) return;
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Could not read the planner request.' }));
    });
  };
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
