import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import {
  CUSTOM_MODEL,
  PROVIDERS,
  PROVIDER_IDS,
  RELAY_MODEL_REQUIRED_ERROR,
  initialProviderModel,
  modelIdError,
  modelSelectValue,
  providerModels,
} from '../src/lib/providers';
import { clearRelaySettings, getProviderModel, setProviderModel } from '../src/lib/api-key';
import { isNonPublicIp, relayEndpoint } from '../src/lib/relay-url';
import { stripSensitive } from '../src/lib/sync-core';
import { createPlannerHandler } from '../server/planner-relay';

describe('provider model lists', () => {
  it('gives every official provider 3-5 common models including its default, without duplicates', () => {
    for (const id of PROVIDER_IDS) {
      const models = providerModels(id);
      if (id === 'relay') continue;
      expect(models.length, id).toBeGreaterThanOrEqual(3);
      expect(models.length, id).toBeLessThanOrEqual(5);
      expect(new Set(models).size, id).toBe(models.length);
      expect(models, id).toContain(PROVIDERS[id].model);
    }
  });

  it('relay has no model dropdown or default: the model ID is free text', () => {
    expect(providerModels('relay')).toEqual([]);
    expect(PROVIDERS.relay.model).toBe('');
    expect(initialProviderModel('relay', null)).toBe('');
  });

  it('migrates a previously saved relay model into the text field initial value', () => {
    // Includes a value picked from the old aggregated dropdown.
    expect(initialProviderModel('relay', 'claude-sonnet-5-5')).toBe('claude-sonnet-5-5');
    expect(initialProviderModel('relay', 'relay-only-model-v2')).toBe('relay-only-model-v2');
    expect(initialProviderModel('openai', null)).toBe(PROVIDERS.openai.model);
    expect(initialProviderModel('openai', 'my-private-model')).toBe('my-private-model');
  });

  it('validates the relay model ID before generating', () => {
    expect(modelIdError('relay', '')).toBe(RELAY_MODEL_REQUIRED_ERROR);
    expect(modelIdError('relay', '   ')).toBe(RELAY_MODEL_REQUIRED_ERROR);
    expect(modelIdError('relay', 'relay-only-model-v2')).toBe('');
    expect(modelIdError('relay', 'x'.repeat(161))).toBe('Enter a valid model ID.');
    expect(modelIdError('openai', '')).toBe('Enter a valid model ID.');
    expect(modelIdError('openai', PROVIDERS.openai.model)).toBe('');
  });

  it('remembers the typed relay model ID in this browser and forgets it on clear', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
    try {
      setProviderModel('relay', '  relay-only-model-v2  ');
      expect(getProviderModel('relay')).toBe('relay-only-model-v2');
      setProviderModel('relay', '');
      expect(getProviderModel('relay')).toBeNull();
      setProviderModel('relay', 'relay-only-model-v2');
      clearRelaySettings();
      expect(getProviderModel('relay')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('saved custom models fall back to the custom option', () => {
    expect(modelSelectValue('openai', PROVIDERS.openai.model)).toBe(PROVIDERS.openai.model);
    expect(modelSelectValue('openai', 'my-private-model')).toBe(CUSTOM_MODEL);
  });
});

describe('relay URL normalization and SSRF guard', () => {
  it.each([
    ['https://relay.example.com/v1', 'https://relay.example.com/v1/chat/completions'],
    ['https://relay.example.com/v1/', 'https://relay.example.com/v1/chat/completions'],
    [
      'https://relay.example.com/proxy/v1/chat/completions',
      'https://relay.example.com/proxy/v1/chat/completions',
    ],
    ['https://relay.example.com', 'https://relay.example.com/v1/chat/completions'],
    ['http://127.0.0.1:3000/v1', 'http://127.0.0.1:3000/v1/chat/completions'],
    ['http://localhost:3000/v1', 'http://127.0.0.1:3000/v1/chat/completions'],
  ])('resolves %s', (input, expected) => {
    expect(relayEndpoint(input)).toBe(expected);
  });

  it.each([
    'http://relay.example.com/v1',
    'https://10.0.0.5/v1',
    'https://192.168.1.10/v1',
    'https://172.16.0.9/v1',
    'https://169.254.169.254/latest/meta-data',
    'https://metadata.google.internal/v1',
    'https://foo.internal/v1',
    'https://nas.local/v1',
    'https://intranet/v1',
    'https://user:pass@relay.example.com/v1',
    'https://relay.example.com/v1?key=example',
    'https://[::1]/v1',
    'https://[fd00::1]/v1',
    'file:///etc/passwd',
    'not a url',
  ])('rejects %s', (input) => {
    // Loopback https is allowed for a local relay; ::1 over https is loopback.
    if (input === 'https://[::1]/v1') {
      expect(relayEndpoint(input)).toBe('https://[::1]/v1/chat/completions');
      return;
    }
    expect(relayEndpoint(input)).toBeUndefined();
  });

  it('classifies non-public IPs', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '100.64.0.1',
      '169.254.169.254',
      '::1',
      'fe80::1',
      'fd12::1',
    ])
      expect(isNonPublicIp(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])
      expect(isNonPublicIp(ip), ip).toBe(false);
  });

  it('relay URL and key never enter synced payloads', () => {
    const out = stripSensitive({
      plan: { title: 'x' },
      relayUrl: 'https://relay.example.com/v1',
      apiUrl: 'https://relay.example.com/v1',
      apiKey: 'secret-value',
    });
    expect(out).toEqual({ plan: { title: 'x' } });
  });
});

type FakeResponse = {
  statusCode: number;
  body: string;
  destroyed: boolean;
  setHeader: () => void;
  once: () => void;
  end: (chunk?: string) => void;
};

async function callPlanner(
  handler: ReturnType<typeof createPlannerHandler>,
  body: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const payload = JSON.stringify(body);
  const req = Readable.from([Buffer.from(payload)]) as unknown as IncomingMessage;
  Object.assign(req, {
    method: 'POST',
    url: '/api/plan',
    socket: { remoteAddress: '203.0.113.7' },
    headers: {
      host: 'family.example',
      origin: 'https://family.example',
      'content-type': 'application/json',
      authorization: 'Bearer relay-test-key',
    },
  });
  const res: FakeResponse = {
    statusCode: 0,
    body: '',
    destroyed: false,
    setHeader: () => undefined,
    once: () => undefined,
    end(chunk?: string) {
      this.body = chunk ?? '';
    },
  };
  handler(req, res as unknown as ServerResponse);
  await vi.waitFor(() => expect(res.statusCode).not.toBe(0));
  return { status: res.statusCode, json: JSON.parse(res.body) as Record<string, unknown> };
}

const relayBody = {
  provider: 'relay',
  apiUrl: 'https://relay.example.com/v1',
  model: 'relay-only-model-v2',
  messages: [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'hi' },
  ],
};

describe('planner relay third-party forwarding', () => {
  it('forwards to the relay chat completions endpoint with the user key', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content: '{"ok":true}' } }],
      }),
    );
    const handler = createPlannerHandler({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      lookupImpl: async () => [{ address: '93.184.216.34' }],
    });
    const result = await callPlanner(handler, relayBody);
    expect(result.status, JSON.stringify(result.json)).toBe(200);
    expect(result.json.content).toBe('{"ok":true}');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://relay.example.com/v1/chat/completions');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer relay-test-key');
    expect(init.redirect).toBe('error');
    expect(JSON.parse(init.body as string).model).toBe('relay-only-model-v2');
  });

  it('rejects relay hostnames resolving to private addresses without fetching', async () => {
    const fetchImpl = vi.fn();
    const handler = createPlannerHandler({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      lookupImpl: async () => [{ address: '192.168.1.10' }],
    });
    const result = await callPlanner(handler, relayBody);
    expect(result.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(JSON.stringify(result.json)).not.toContain('relay-test-key');
  });

  it('rejects private relay URLs before any DNS or fetch', async () => {
    const fetchImpl = vi.fn();
    const lookupImpl = vi.fn(async () => [{ address: '93.184.216.34' }]);
    const handler = createPlannerHandler({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      lookupImpl,
    });
    const result = await callPlanner(handler, {
      ...relayBody,
      apiUrl: 'https://169.254.169.254/latest/meta-data',
    });
    expect(result.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(lookupImpl).not.toHaveBeenCalled();
  });
});
