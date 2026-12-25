import { describe, expect, it, vi } from 'vitest';
import {
  authRequestTimeoutMs,
  authRetryDelayMs,
  changePassword,
  loginAccount,
  logoutAccount,
  probeSync,
  registerAccount,
  SyncEngine,
  type SyncStatus,
} from '../src/lib/sync';
import {
  accountMarker,
  generateMemberId,
  isEmptyState,
  isValidPassword,
  mergeStates,
  normalizePhone,
  phoneTail,
  stripSensitive,
} from '../src/lib/sync-core';
import { initialState, type Session, type State } from '../src/lib/training';
import { classicPlan } from '../src/lib/plan';

function session(id: string, overrides: Partial<Session> = {}): Session {
  return {
    id,
    date: '2026-12-09',
    type: 'A',
    week: 1,
    startedAt: 1000,
    sleep: 8,
    backBefore: 0,
    sets: { squat: [{ kg: 0, reps: 9, done: true }] },
    ...overrides,
  };
}

function stateWith(overrides: Partial<State> = {}): State {
  return {
    startDate: '2026-12-09',
    sessions: [],
    draft: null,
    walks: [],
    plan: { ...classicPlan(), createdAt: 100 },
    ...overrides,
  };
}

describe('stripSensitive', () => {
  it('removes credential-looking keys at any depth without mutating the input', () => {
    const input = {
      name: 'Bo',
      apiKey: 'sk-live',
      nested: { token: 'abc', keep: 1, deeper: [{ password: 'x', ok: true }] },
      list: [{ secretValue: 'y', reps: 9 }],
    };
    const out = stripSensitive(input);
    expect(JSON.stringify(out)).not.toMatch(/sk-live|abc|secretValue|password/);
    expect(out).toEqual({
      name: 'Bo',
      nested: { keep: 1, deeper: [{ ok: true }] },
      list: [{ reps: 9 }],
    });
    expect(input.apiKey).toBe('sk-live');
  });
});

describe('mergeStates', () => {
  it('unions sessions and walks by id from both devices', () => {
    const local = stateWith({
      sessions: [session('s1'), session('s2')],
      walks: [{ id: 'w1', date: '2026-12-09', minutes: 20 }],
    });
    const server = stateWith({
      sessions: [session('s2'), session('s3')],
      walks: [{ id: 'w2', date: '2026-12-10', minutes: 30 }],
    });
    const merged = mergeStates(local, server);
    expect(merged.sessions.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(merged.walks.map((w) => w.id)).toEqual(['w1', 'w2']);
  });

  it('keeps the finished copy when the same session exists on both sides', () => {
    const local = stateWith({ sessions: [session('s1')] });
    const server = stateWith({ sessions: [session('s1', { finishedAt: 2000, notes: 'done' })] });
    expect(mergeStates(local, server).sessions[0].notes).toBe('done');
  });

  it('unions extra exercises by id and keeps the copy with more completed sets', () => {
    const local = stateWith({
      sessions: [
        session('s1', {
          finishedAt: 2000,
          extra: [
            { id: 'x1', name: 'Cable fly', sets: [{ kg: 5, reps: 12, done: true }] },
            { id: 'x2', name: 'Walk', sets: [{ kg: 0, reps: 10, done: true }] },
          ],
        }),
      ],
      draft: session('s9', {
        extra: [{ id: 'x3', name: 'Plank', sets: [{ kg: 0, reps: 30, done: false }] }],
      }),
    });
    const server = stateWith({
      sessions: [
        session('s1', {
          finishedAt: 3000,
          extra: [
            {
              id: 'x1',
              name: 'Cable fly',
              sets: [
                { kg: 5, reps: 12, done: true },
                { kg: 5, reps: 10, done: true },
              ],
            },
          ],
        }),
      ],
      draft: session('s9', {
        extra: [{ id: 'x4', name: 'Stretch', sets: [{ kg: 0, reps: 5, done: true }] }],
      }),
    });
    const merged = mergeStates(local, server);
    expect(merged.sessions[0].extra?.map((e) => e.id).sort()).toEqual(['x1', 'x2']);
    expect(merged.sessions[0].extra?.find((e) => e.id === 'x1')?.sets).toHaveLength(2);
    expect(merged.draft?.extra?.map((e) => e.id).sort()).toEqual(['x3', 'x4']);
    expect(JSON.stringify(stripSensitive(merged))).toContain('Cable fly');
  });

  it('drops a draft that was finished on the other device', () => {
    const local = stateWith({ draft: session('s9') });
    const server = stateWith({ sessions: [session('s9', { finishedAt: 2000 })] });
    const merged = mergeStates(local, server);
    expect(merged.draft).toBeNull();
    expect(merged.sessions).toHaveLength(1);
  });

  it('follows the newer plan, and the server plan when timestamps tie', () => {
    const local = stateWith({ plan: { ...classicPlan(), createdAt: 200, title: 'Local plan' } });
    const server = stateWith({ plan: { ...classicPlan(), createdAt: 100, title: 'Server plan' } });
    expect(mergeStates(local, server).plan?.title).toBe('Local plan');
    const tied = stateWith({ plan: { ...classicPlan(), createdAt: 100, title: 'Local plan' } });
    expect(mergeStates(tied, server).plan?.title).toBe('Server plan');
  });
});

describe('isEmptyState', () => {
  it('treats a fresh log as empty and a planned log as non-empty', () => {
    expect(isEmptyState(initialState())).toBe(true);
    expect(isEmptyState(stateWith())).toBe(false);
  });
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeEngine(local: State, fetchImpl: typeof fetch, seedLocal = true) {
  let current = local;
  const statuses: SyncStatus[] = [];
  const engine = new SyncEngine({
    authToken: 'session-token-1',
    getLocal: () => current,
    applyRemote: (next) => {
      current = next;
    },
    onStatus: (status) => statuses.push(status),
    seedLocal,
    fetchImpl,
    debounceMs: 5,
  });
  return {
    engine,
    statuses,
    get current() {
      return current;
    },
    setLocal(next: State) {
      current = next;
    },
  };
}

describe('SyncEngine', () => {
  it('adopts the server log when the local log is empty', async () => {
    const serverState = stateWith({ sessions: [session('s1')] });
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { state: serverState, revision: 3, updatedAt: '2026-12-09T00:00:00Z' }),
    ) as unknown as typeof fetch;
    const harness = makeEngine(initialState(), fetchImpl);
    await harness.engine.start();
    expect(harness.current.sessions).toHaveLength(1);
    expect(harness.statuses.at(-1)?.kind).toBe('synced');
  });

  it('seeds an empty server row from the local log, stripping sensitive fields', async () => {
    const local = stateWith({ sessions: [session('s1')] }) as State & { apiKey?: string };
    local.apiKey = 'sk-should-not-sync';
    const calls: { method: string; body?: string }[] = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      calls.push({ method: init?.method ?? 'GET', body: init?.body as string });
      if (init?.method === 'PUT')
        return jsonResponse(200, { state: local, revision: 1, updatedAt: '2026-12-09T00:00:00Z' });
      return jsonResponse(200, { state: null, revision: 0, updatedAt: null });
    }) as unknown as typeof fetch;
    const harness = makeEngine(local, fetchImpl);
    await harness.engine.start();
    const put = calls.find((call) => call.method === 'PUT');
    expect(put).toBeTruthy();
    expect(put?.body).not.toContain('sk-should-not-sync');
    expect(JSON.parse(put?.body ?? '{}').baseRevision).toBe(0);
    expect(harness.engine.isDirty).toBe(false);
  });

  it('does not seed a fresh identity with a previous local log', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { state: null, revision: 0, updatedAt: null }),
    ) as unknown as typeof fetch;
    const harness = makeEngine(stateWith({ sessions: [session('s1')] }), fetchImpl, false);
    await harness.engine.start();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(isEmptyState(harness.current)).toBe(true);
  });

  it('merges and retries once after a 409 conflict', async () => {
    const serverState = stateWith({ sessions: [session('server-only')] });
    let putCount = 0;
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'PUT')
        return jsonResponse(200, { state: null, revision: 0, updatedAt: null });
      putCount += 1;
      if (putCount === 1)
        return jsonResponse(409, {
          state: serverState,
          revision: 5,
          updatedAt: '2026-12-09T00:00:00Z',
        });
      const body = JSON.parse(init.body as string) as { state: State; baseRevision: number };
      expect(body.baseRevision).toBe(5);
      expect(body.state.sessions.map((s) => s.id).sort()).toEqual(['local-only', 'server-only']);
      return jsonResponse(200, {
        state: body.state,
        revision: 6,
        updatedAt: '2026-12-09T00:01:00Z',
      });
    }) as unknown as typeof fetch;
    const harness = makeEngine(stateWith({ sessions: [session('local-only')] }), fetchImpl);
    await harness.engine.start();
    expect(putCount).toBe(2);
    expect(harness.current.sessions.map((s) => s.id).sort()).toEqual(['local-only', 'server-only']);
    expect(harness.engine.isDirty).toBe(false);
  });

  it('falls back to local mode when sync is not configured', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(501, { error: 'Sync is not configured on this server.' }),
    ) as unknown as typeof fetch;
    const harness = makeEngine(stateWith(), fetchImpl);
    await harness.engine.start();
    expect(harness.statuses.at(-1)).toEqual({ kind: 'local' });
    harness.engine.markDirty();
    expect(harness.engine.isDirty).toBe(false);
  });

  it('keeps dirty state when offline and pushes on flush after reconnect', async () => {
    let online = false;
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      if (!online) throw new TypeError('network down');
      if (init?.method === 'PUT')
        return jsonResponse(200, { state: {}, revision: 1, updatedAt: '2026-12-09T00:00:00Z' });
      return jsonResponse(200, { state: null, revision: 0, updatedAt: null });
    }) as unknown as typeof fetch;
    const harness = makeEngine(stateWith({ sessions: [session('s1')] }), fetchImpl);
    await harness.engine.start();
    expect(harness.statuses.at(-1)?.kind).toBe('offline');
    expect(harness.engine.isDirty).toBe(true);
    online = true;
    await harness.engine.flush();
    expect(harness.engine.isDirty).toBe(false);
    expect(harness.statuses.at(-1)?.kind).toBe('synced');
  });
});

describe('phone accounts', () => {
  it('normalizes mainland and international phone numbers', () => {
    expect(normalizePhone('13800000000')).toBe('13800000000');
    expect(normalizePhone('+86 138-0000-0000')).toBe('13800000000');
    expect(normalizePhone('008613800000000')).toBe('13800000000');
    expect(normalizePhone('8613800000000')).toBe('13800000000');
    expect(normalizePhone('+14155552671')).toBe('+14155552671');
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('23800000000')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });

  it('validates password length and masks the phone tail', () => {
    expect(isValidPassword('1234567')).toBe(false);
    expect(isValidPassword('12345678')).toBe(true);
    expect(isValidPassword('x'.repeat(129))).toBe(false);
    expect(phoneTail('13800000000')).toBe('****0000');
  });

  it('derives an irreversible account marker that differs per phone', async () => {
    const marker = await accountMarker('13800000000');
    expect(marker).toMatch(/^[0-9a-f]{64}$/);
    expect(marker).not.toContain('13800000000');
    await expect(accountMarker('13800000000')).resolves.toBe(marker);
    await expect(accountMarker('13911112222')).resolves.not.toBe(marker);
  });

  it('generates m_ ids with 10 lowercase alphanumerics', () => {
    expect(generateMemberId(() => 0)).toBe('m_aaaaaaaaaa');
    expect(generateMemberId(() => 0.999)).toBe('m_9999999999');
    expect(generateMemberId()).toMatch(/^m_[a-z0-9]{10}$/);
  });

  it('gives auth requests a 30s budget for cross-region round-trips', async () => {
    expect(authRequestTimeoutMs).toBe(30_000);
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    try {
      const slowFetch = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return jsonResponse(201, { token: 'tok-slow', expiresAt: '2027-01-08T00:00:00Z' });
      }) as unknown as typeof fetch;
      await expect(
        registerAccount('13911112222', 'correct horse battery', '', slowFetch),
      ).resolves.toMatchObject({ ok: true, token: 'tok-slow' });
      expect(timeoutSpy).toHaveBeenCalledWith(30_000);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it('retries auth once on network failure, never on business errors', async () => {
    expect(authRetryDelayMs).toBe(1_000);

    // First attempt throws (machine waking / timeout), retry succeeds.
    let loginCalls = 0;
    const flakyLogin = vi.fn(async () => {
      loginCalls += 1;
      if (loginCalls === 1) throw new TypeError('network down');
      return jsonResponse(200, { token: 'tok-retry', expiresAt: '2027-01-08T00:00:00Z' });
    }) as unknown as typeof fetch;
    await expect(
      loginAccount('13800000000', 'correct horse battery', true, flakyLogin),
    ).resolves.toEqual({ ok: true, token: 'tok-retry', expiresAt: '2027-01-08T00:00:00Z' });
    expect(loginCalls).toBe(2);

    // Register whose first response was lost after succeeding server-side:
    // the retry surfaces registration_conflict (copy guides to log in).
    let registerCalls = 0;
    const lostRegister = vi.fn(async () => {
      registerCalls += 1;
      if (registerCalls === 1) throw new DOMException('timed out', 'TimeoutError');
      return jsonResponse(409, {
        error: 'registration_conflict',
        message: '无法完成注册，请确认手机号，或直接登录。',
      });
    }) as unknown as typeof fetch;
    await expect(
      registerAccount('13911112222', 'correct horse battery', '', lostRegister),
    ).resolves.toMatchObject({ ok: false, error: 'registration_conflict' });
    expect(registerCalls).toBe(2);

    // Both attempts throw: unavailable, exactly two calls.
    const downFetch = vi.fn(async () => {
      throw new TypeError('network down');
    }) as unknown as typeof fetch;
    await expect(
      changePassword('tok-1', 'correct horse battery', 'new password 123', downFetch),
    ).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(downFetch).toHaveBeenCalledTimes(2);

    // A returned 4xx business error is final: no retry.
    const deniedFetch = vi.fn(async () =>
      jsonResponse(401, { error: 'invalid_credentials', message: '手机号或密码不正确。' }),
    ) as unknown as typeof fetch;
    await expect(
      loginAccount('13800000000', 'wrong password', false, deniedFetch),
    ).resolves.toMatchObject({ ok: false, error: 'invalid_credentials' });
    expect(deniedFetch).toHaveBeenCalledTimes(1);
  });

  it('logs in and registers through the relay without exposing identity fields', async () => {
    const loginFetch = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('/api/auth/login');
      expect(JSON.parse(init?.body as string)).toEqual({
        phone: '13800000000',
        password: 'correct horse battery',
        remember: true,
      });
      return jsonResponse(200, { token: 'tok-1', expiresAt: '2027-01-08T00:00:00Z' });
    }) as unknown as typeof fetch;
    await expect(
      loginAccount('13800000000', 'correct horse battery', true, loginFetch),
    ).resolves.toEqual({ ok: true, token: 'tok-1', expiresAt: '2027-01-08T00:00:00Z' });

    const badFetch = vi.fn(async () =>
      jsonResponse(401, { error: 'invalid_credentials', message: '手机号或密码不正确。' }),
    ) as unknown as typeof fetch;
    await expect(loginAccount('13800000000', 'wrong password', false, badFetch)).resolves.toEqual({
      ok: false,
      error: 'invalid_credentials',
      message: '手机号或密码不正确。',
    });

    const registerFetch = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('/api/auth/register');
      expect(JSON.parse(init?.body as string)).toEqual({
        phone: '13911112222',
        password: 'correct horse battery',
        inviteCode: 'family-invite',
      });
      return jsonResponse(201, { token: 'tok-2', expiresAt: '2027-01-08T00:00:00Z' });
    }) as unknown as typeof fetch;
    await expect(
      registerAccount('13911112222', 'correct horse battery', 'family-invite', registerFetch),
    ).resolves.toEqual({ ok: true, token: 'tok-2', expiresAt: '2027-01-08T00:00:00Z' });

    const deniedFetch = vi.fn(async () =>
      jsonResponse(403, { error: 'registration_not_allowed' }),
    ) as unknown as typeof fetch;
    await expect(
      registerAccount('13911112222', 'correct horse battery', '', deniedFetch),
    ).resolves.toMatchObject({ ok: false, error: 'registration_not_allowed' });

    const localFetch = vi.fn(async () =>
      jsonResponse(501, { error: 'x' }),
    ) as unknown as typeof fetch;
    await expect(
      loginAccount('13800000000', 'correct horse battery', true, localFetch),
    ).resolves.toEqual({ ok: false, error: 'local' });
  });

  it('logs out and changes password with the bearer session', async () => {
    const seen: { url: string; headers?: Record<string, string>; body?: string }[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      seen.push({
        url,
        headers: init?.headers as Record<string, string>,
        body: init?.body as string,
      });
      return jsonResponse(200, { ok: true });
    }) as unknown as typeof fetch;
    await logoutAccount('tok-1', fetchImpl);
    await expect(
      changePassword('tok-1', 'correct horse battery', 'new password 123', fetchImpl),
    ).resolves.toEqual({ ok: true });
    expect(seen[0].url).toBe('/api/auth/logout');
    expect(seen[0].headers?.authorization).toBe('Bearer tok-1');
    expect(seen[1].url).toBe('/api/auth/change-password');
    expect(JSON.parse(seen[1].body ?? '{}')).toEqual({
      currentPassword: 'correct horse battery',
      newPassword: 'new password 123',
    });
  });

  it('probes whether account sync is configured without a token', async () => {
    const configured = vi.fn(async (url: string) => {
      expect(url).toBe('/api/auth/me');
      return jsonResponse(401, { error: 'unauthorized' });
    }) as unknown as typeof fetch;
    await expect(probeSync(configured)).resolves.toBe('configured');
    const local = vi.fn(async () => jsonResponse(501, { error: 'x' })) as unknown as typeof fetch;
    await expect(probeSync(local)).resolves.toBe('local');
    const down = vi.fn(async () => {
      throw new TypeError('network down');
    }) as unknown as typeof fetch;
    await expect(probeSync(down)).resolves.toBe('unknown');
  });

  it('sends the session token as a bearer credential and no member id', async () => {
    const seen: { url: string; headers?: Record<string, string> }[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      seen.push({ url, headers: init?.headers as Record<string, string> });
      return jsonResponse(200, { state: null, revision: 0, updatedAt: null });
    }) as unknown as typeof fetch;
    const harness = makeEngine(initialState(), fetchImpl);
    await harness.engine.start();
    expect(seen[0].url).toBe('/api/sync');
    expect(seen[0].headers?.authorization).toBe('Bearer session-token-1');
  });

  it('keeps the local log and reports signed-out when the session is rejected', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return jsonResponse(401, { error: 'unauthorized' });
    }) as unknown as typeof fetch;
    let unauthorizedNotified = false;
    let current = stateWith({ sessions: [session('keep-me')] });
    const statuses: SyncStatus[] = [];
    const engine = new SyncEngine({
      authToken: 'revoked-token',
      getLocal: () => current,
      applyRemote: (next) => {
        current = next;
      },
      onStatus: (status) => statuses.push(status),
      onUnauthorized: () => {
        unauthorizedNotified = true;
      },
      fetchImpl,
    });
    await engine.start();
    expect(statuses.at(-1)).toEqual({ kind: 'signed-out' });
    expect(unauthorizedNotified).toBe(true);
    expect(current.sessions.map((entry) => entry.id)).toEqual(['keep-me']);
    engine.markDirty();
    await engine.flush();
    expect(calls).toEqual(['GET /api/sync']);
  });
});
