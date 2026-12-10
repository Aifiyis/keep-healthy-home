import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import {
  createAuthHandler,
  createSyncHandler,
  hashPassword,
  verifyPassword,
  type SyncRelayEnv,
} from '../server/sync-relay';

const env: SyncRelayEnv = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
};

const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

type FakeResponse = {
  statusCode: number;
  body: string;
  destroyed: boolean;
  setHeader: () => void;
  end: (chunk?: string) => void;
};

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

async function call(
  handler: Handler,
  options: {
    method: string;
    url: string;
    body?: unknown;
    headers?: Record<string, string>;
    remoteAddress?: string;
  },
): Promise<{ status: number; json: Record<string, unknown> }> {
  const payload = options.body === undefined ? '' : JSON.stringify(options.body);
  const req = Readable.from(payload ? [Buffer.from(payload)] : []) as unknown as IncomingMessage;
  Object.assign(req, {
    method: options.method,
    url: options.url,
    socket: { remoteAddress: options.remoteAddress ?? '203.0.113.7' },
    headers: {
      host: 'family.example',
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...options.headers,
    },
  });
  const res: FakeResponse = {
    statusCode: 0,
    body: '',
    destroyed: false,
    setHeader: () => undefined,
    end(chunk?: string) {
      this.body = chunk ?? '';
    },
  };
  await handler(req, res as unknown as ServerResponse);
  return { status: res.statusCode, json: JSON.parse(res.body) as Record<string, unknown> };
}

function upstreamJson(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const sampleState = { startDate: '2026-12-09', sessions: [], draft: null, walks: [] };
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const ADMIN_PHONE = '13800000000';

/**
 * Stateful mock of the Supabase PostgREST surface the relay uses: eq/neq/is
 * filters, insert with primary-key/unique conflicts, patch returning rows.
 * Seeded with an internal admin member and its allowlisted phone.
 */
function mockSupabase(seedAccounts = 0) {
  type Row = Record<string, unknown>;
  const tables: Record<string, Row[]> = {
    workout_members: [{ member_id: 'm_admin', display_name: 'admin', active: true }],
    workout_registration_allowlist: [
      { phone: ADMIN_PHONE, member_id: 'm_admin', internal_label: 'admin', used_at: null },
    ],
    workout_accounts: Array.from({ length: seedAccounts }, (_, i) => ({
      member_id: `m_seed${i}`,
      phone: `139000000${String(i).padStart(2, '0')}`,
      password_hash: 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA',
      failed_count: 0,
      locked_until: null,
    })),
    workout_sessions: [],
    workout_state: [],
  };
  const primaryKeys: Record<string, string> = {
    workout_members: 'member_id',
    workout_registration_allowlist: 'phone',
    workout_accounts: 'member_id',
    workout_sessions: 'token_hash',
    workout_state: 'member_id',
  };
  const seen: { url: string; init?: RequestInit }[] = [];

  function matches(row: Row, params: URLSearchParams): boolean {
    for (const [key, value] of params) {
      if (key === 'select') continue;
      const [op, ...rest] = value.split('.');
      const expected = rest.join('.');
      if (op === 'eq' && String(row[key]) !== expected) return false;
      if (op === 'neq' && String(row[key]) === expected) return false;
      if (op === 'is' && expected === 'null' && row[key] !== null && row[key] !== undefined)
        return false;
    }
    return true;
  }

  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    seen.push({ url, init });
    const parsed = new URL(url);
    const table = parsed.pathname.split('/').at(-1) ?? '';
    const rows = tables[table];
    if (!rows) return upstreamJson(404, {});
    const method = init?.method ?? 'GET';
    if (method === 'GET')
      return upstreamJson(
        200,
        rows.filter((row) => matches(row, parsed.searchParams)).map((row) => ({ ...row })),
      );
    const body = JSON.parse(init?.body as string) as Row | Row[];
    if (method === 'POST') {
      const incoming = Array.isArray(body) ? body : [body];
      for (const row of incoming) {
        const pk = primaryKeys[table];
        if (rows.some((existing) => existing[pk] === row[pk])) return upstreamJson(409, {});
        if (table === 'workout_accounts' && rows.some((existing) => existing.phone === row.phone))
          return upstreamJson(409, {});
      }
      const inserted = incoming.map((row) => ({
        failed_count: 0,
        locked_until: null,
        revoked_at: null,
        active: true,
        ...row,
      }));
      rows.push(...inserted);
      return upstreamJson(201, inserted);
    }
    if (method === 'PATCH') {
      const updated: Row[] = [];
      for (const row of rows) {
        if (!matches(row, parsed.searchParams)) continue;
        Object.assign(row, body as Row);
        updated.push({ ...row });
      }
      return upstreamJson(200, updated);
    }
    return upstreamJson(405, {});
  }) as unknown as typeof fetch;
  return { fetchImpl, seen, tables };
}

function makeHandlers(
  mock: ReturnType<typeof mockSupabase>,
  overrides: Partial<SyncRelayEnv> = {},
  nowRef = { value: Date.parse('2026-12-09T12:00:00Z') },
) {
  let tokenCount = 0;
  const options = {
    env: () => ({ ...env, ...overrides }),
    fetchImpl: mock.fetchImpl,
    random: () => 0,
    newSessionToken: () => `session-token-${++tokenCount}`,
    now: () => nowRef.value,
  };
  return {
    auth: createAuthHandler(options),
    sync: createSyncHandler(options),
    nowRef,
  };
}

async function registerAdmin(auth: Handler, password = 'correct horse battery') {
  return call(auth, {
    method: 'POST',
    url: '/register',
    body: { phone: ADMIN_PHONE, password },
  });
}

describe('password hashing', () => {
  it('stores a self-describing scrypt hash and verifies timing-safely', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$[^$]+\$[^$]+$/);
    expect(stored).not.toContain('correct horse');
    await expect(verifyPassword('correct horse battery', stored)).resolves.toBe(true);
    await expect(verifyPassword('wrong password', stored)).resolves.toBe(false);
    await expect(verifyPassword('correct horse battery', 'not-a-hash')).resolves.toBe(false);
  });
});

describe('registration', () => {
  it('registers an allowlisted phone onto its pre-bound member and marks the allowlist used', async () => {
    const mock = mockSupabase();
    const { auth, sync } = makeHandlers(mock);
    const result = await registerAdmin(auth);
    expect(result.status).toBe(201);
    expect(result.json.token).toBe('session-token-1');
    expect(result.json).not.toHaveProperty('memberId');
    expect(JSON.stringify(result.json)).not.toContain(ADMIN_PHONE);

    const account = mock.tables.workout_accounts[0];
    expect(account.member_id).toBe('m_admin');
    expect(account.phone).toBe(ADMIN_PHONE);
    expect(String(account.password_hash)).toMatch(/^scrypt\$/);
    expect(JSON.stringify(mock.tables)).not.toContain('correct horse battery');
    expect(mock.tables.workout_registration_allowlist[0].used_at).toBeTruthy();
    // Session token is stored only as its hash.
    expect(mock.tables.workout_sessions[0].token_hash).toBe(sha256('session-token-1'));
    expect(JSON.stringify(mock.tables.workout_sessions)).not.toContain('session-token-1');

    const put = await call(sync, {
      method: 'PUT',
      url: '/',
      headers: bearer('session-token-1'),
      body: { state: { ...sampleState, apiKey: 'sk-nope' }, baseRevision: 0 },
    });
    expect(put.status).toBe(200);
    expect(mock.tables.workout_state[0].member_id).toBe('m_admin');
    expect(mock.tables.workout_state[0].state).not.toHaveProperty('apiKey');
  });

  it('registers from the InstaBox publish origin behind the tunnel (internal Host)', async () => {
    const mock = mockSupabase();
    const { auth } = makeHandlers(mock);
    const result = await call(auth, {
      method: 'POST',
      url: '/register',
      headers: {
        host: '127.0.0.1:4173',
        origin: 'https://8080-agrftdbghopnn3pmb5vtongxny.instabox.tech',
      },
      body: { phone: ADMIN_PHONE, password: 'correct horse battery' },
    });
    expect(result.status).toBe(201);
  });

  it('runs the three registration read checks concurrently', async () => {
    const mock = mockSupabase();
    let inFlight = 0;
    let maxInFlight = 0;
    const baseFetch = mock.fetchImpl as unknown as (
      url: string,
      init?: RequestInit,
    ) => Promise<Response>;
    const delayedFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 30));
        inFlight -= 1;
      }
      return baseFetch(url, init);
    }) as unknown as typeof fetch;
    const auth = createAuthHandler({
      env: () => env,
      fetchImpl: delayedFetch,
      random: () => 0,
      newSessionToken: () => 'session-token-parallel',
      now: () => Date.parse('2026-12-09T12:00:00Z'),
    });
    const result = await registerAdmin(auth);
    expect(result.status).toBe(201);
    expect(maxInFlight).toBe(3);
  });

  it('normalizes +86 phone numbers before allowlist lookup', async () => {
    const mock = mockSupabase();
    const { auth } = makeHandlers(mock);
    const result = await call(auth, {
      method: 'POST',
      url: '/register',
      body: { phone: '+86 138-0000-0000', password: 'correct horse battery' },
    });
    expect(result.status).toBe(201);
    expect(mock.tables.workout_accounts[0].phone).toBe(ADMIN_PHONE);
  });

  it('rejects non-allowlisted phones when the invite switch is off', async () => {
    const mock = mockSupabase();
    const { auth } = makeHandlers(mock);
    const result = await call(auth, {
      method: 'POST',
      url: '/register',
      body: { phone: '13911112222', password: 'correct horse battery', inviteCode: 'family' },
    });
    expect(result.status).toBe(403);
    expect(result.json.error).toBe('registration_not_allowed');
    expect(mock.tables.workout_accounts).toHaveLength(0);
  });

  it('allows invite-code registration only when the switch is on and the code matches', async () => {
    const mock = mockSupabase();
    const { auth } = makeHandlers(mock, {
      REGISTRATION_INVITE_CODE_HASH: sha256('family-invite'),
    });
    const wrong = await call(auth, {
      method: 'POST',
      url: '/register',
      body: { phone: '13911112222', password: 'correct horse battery', inviteCode: 'nope' },
    });
    expect(wrong.status).toBe(403);
    const right = await call(auth, {
      method: 'POST',
      url: '/register',
      body: {
        phone: '13911112222',
        password: 'correct horse battery',
        inviteCode: 'family-invite',
      },
    });
    expect(right.status).toBe(201);
    expect(mock.tables.workout_accounts[0].member_id).toBe('m_aaaaaaaaaa');
    // Anonymous member label stays empty and internal.
    const member = mock.tables.workout_members.find((row) => row.member_id === 'm_aaaaaaaaaa');
    expect(member?.display_name).toBe('');
  });

  it('rejects duplicate registration, weak passwords and invalid phones', async () => {
    const mock = mockSupabase();
    const { auth } = makeHandlers(mock);
    await registerAdmin(auth);
    const duplicate = await registerAdmin(auth);
    expect(duplicate.status).toBe(409);
    expect(duplicate.json.error).toBe('registration_conflict');
    const weak = await call(auth, {
      method: 'POST',
      url: '/register',
      body: { phone: '13911112222', password: 'short' },
    });
    expect(weak.status).toBe(400);
    expect(weak.json.error).toBe('invalid_password');
    const badPhone = await call(auth, {
      method: 'POST',
      url: '/register',
      body: { phone: '12345', password: 'correct horse battery' },
    });
    expect(badPhone.status).toBe(400);
    expect(badPhone.json.error).toBe('invalid_phone');
  });

  it('enforces the account cap', async () => {
    const mock = mockSupabase(30);
    const { auth } = makeHandlers(mock);
    const result = await registerAdmin(auth);
    expect(result.status).toBe(409);
    expect(result.json.error).toBe('member_limit');
  });
});

describe('login and sessions', () => {
  it('logs in, honours remember-me expiry, and logout revokes the session', async () => {
    const mock = mockSupabase();
    const { auth, sync, nowRef } = makeHandlers(mock);
    await registerAdmin(auth);
    const remembered = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'correct horse battery', remember: true },
    });
    expect(remembered.status).toBe(200);
    expect(Date.parse(remembered.json.expiresAt as string) - nowRef.value).toBe(
      30 * 24 * 60 * 60_000,
    );
    const short = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'correct horse battery', remember: false },
    });
    expect(Date.parse(short.json.expiresAt as string) - nowRef.value).toBe(24 * 60 * 60_000);
    expect(JSON.stringify(short.json)).not.toContain('m_admin');

    const me = await call(auth, {
      method: 'GET',
      url: '/me',
      headers: bearer(short.json.token as string),
    });
    expect(me.status).toBe(200);
    expect(me.json.authenticated).toBe(true);
    expect(me.json).not.toHaveProperty('memberId');

    const logout = await call(auth, {
      method: 'POST',
      url: '/logout',
      headers: bearer(short.json.token as string),
      body: {},
    });
    expect(logout.status).toBe(200);
    const afterLogout = await call(sync, {
      method: 'GET',
      url: '/',
      headers: bearer(short.json.token as string),
    });
    expect(afterLogout.status).toBe(401);
  });

  it('answers the same 401 for wrong password and unknown phone', async () => {
    const mock = mockSupabase();
    const { auth } = makeHandlers(mock);
    await registerAdmin(auth);
    const wrong = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'wrong password' },
    });
    const unknown = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: '13911112222', password: 'wrong password' },
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.json).toEqual(unknown.json);
    expect(wrong.json.error).toBe('invalid_credentials');
  });

  it('locks the account after 5 failures and unlocks after 15 minutes', async () => {
    const mock = mockSupabase();
    const { auth, nowRef } = makeHandlers(mock);
    await registerAdmin(auth);
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = await call(auth, {
        method: 'POST',
        url: '/login',
        body: { phone: ADMIN_PHONE, password: 'wrong password' },
      });
      expect(result.status).toBe(401);
    }
    const locked = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'correct horse battery' },
    });
    expect(locked.status).toBe(429);
    expect(locked.json.error).toBe('account_locked');
    nowRef.value += 15 * 60_000 + 1;
    const after = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'correct horse battery' },
    });
    expect(after.status).toBe(200);
    expect(mock.tables.workout_accounts[0].failed_count).toBe(0);
    expect(mock.tables.workout_accounts[0].locked_until).toBeNull();
  });

  it('rejects expired sessions on sync and /me', async () => {
    const mock = mockSupabase();
    const { auth, sync, nowRef } = makeHandlers(mock);
    const registered = await registerAdmin(auth);
    const token = registered.json.token as string;
    nowRef.value += 31 * 24 * 60 * 60_000;
    const me = await call(auth, { method: 'GET', url: '/me', headers: bearer(token) });
    expect(me.status).toBe(401);
    const pull = await call(sync, { method: 'GET', url: '/', headers: bearer(token) });
    expect(pull.status).toBe(401);
  });

  it('changes password, revokes other sessions, and rejects the old password', async () => {
    const mock = mockSupabase();
    const { auth } = makeHandlers(mock);
    const registered = await registerAdmin(auth);
    const other = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'correct horse battery', remember: true },
    });
    const wrongCurrent = await call(auth, {
      method: 'POST',
      url: '/change-password',
      headers: bearer(registered.json.token as string),
      body: { currentPassword: 'nope-nope-nope', newPassword: 'new password 123' },
    });
    expect(wrongCurrent.status).toBe(401);
    const changed = await call(auth, {
      method: 'POST',
      url: '/change-password',
      headers: bearer(registered.json.token as string),
      body: { currentPassword: 'correct horse battery', newPassword: 'new password 123' },
    });
    expect(changed.status).toBe(200);
    const otherMe = await call(auth, {
      method: 'GET',
      url: '/me',
      headers: bearer(other.json.token as string),
    });
    expect(otherMe.status).toBe(401);
    const currentMe = await call(auth, {
      method: 'GET',
      url: '/me',
      headers: bearer(registered.json.token as string),
    });
    expect(currentMe.status).toBe(200);
    const oldLogin = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'correct horse battery' },
    });
    expect(oldLogin.status).toBe(401);
    const newLogin = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'new password 123' },
    });
    expect(newLogin.status).toBe(200);
  });
});

describe('sync relay', () => {
  it('requires a valid session and 404s old identity paths', async () => {
    const mock = mockSupabase();
    const { auth, sync } = makeHandlers(mock);
    const registered = await registerAdmin(auth);
    const noToken = await call(sync, { method: 'GET', url: '/' });
    expect(noToken.status).toBe(401);
    const badToken = await call(sync, { method: 'GET', url: '/', headers: bearer('nope') });
    expect(badToken.status).toBe(401);
    const oldPath = await call(sync, {
      method: 'GET',
      url: '/m_admin',
      headers: bearer(registered.json.token as string),
    });
    expect(oldPath.status).toBe(404);
    const unknownAuth = await call(auth, { method: 'POST', url: '/bind', body: {} });
    expect(unknownAuth.status).toBe(404);
  });

  it('compare-and-swaps on revision and conflicts with the latest copy', async () => {
    const mock = mockSupabase();
    const { auth, sync } = makeHandlers(mock);
    const registered = await registerAdmin(auth);
    const headers = bearer(registered.json.token as string);
    const first = await call(sync, {
      method: 'PUT',
      url: '/',
      headers,
      body: { state: sampleState, baseRevision: 0 },
    });
    expect(first.json.revision).toBe(1);
    const second = await call(sync, {
      method: 'PUT',
      url: '/',
      headers,
      body: { state: sampleState, baseRevision: 1 },
    });
    expect(second.json.revision).toBe(2);
    const conflict = await call(sync, {
      method: 'PUT',
      url: '/',
      headers,
      body: { state: sampleState, baseRevision: 1 },
    });
    expect(conflict.status).toBe(409);
    expect(conflict.json.revision).toBe(2);
  });

  it('answers 501 when Supabase env is not configured', async () => {
    const mock = mockSupabase();
    const auth = createAuthHandler({ env: () => ({}), fetchImpl: mock.fetchImpl });
    const sync = createSyncHandler({ env: () => ({}), fetchImpl: mock.fetchImpl });
    const login = await call(auth, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'correct horse battery' },
    });
    expect(login.status).toBe(501);
    const pull = await call(sync, { method: 'GET', url: '/', headers: bearer('x') });
    expect(pull.status).toBe(501);
  });

  it('rejects cross-origin requests and never echoes credentials on failure', async () => {
    const mock = mockSupabase();
    const { auth } = makeHandlers(mock);
    const crossOrigin = await call(auth, {
      method: 'POST',
      url: '/login',
      headers: { origin: 'https://evil.example' },
      body: { phone: ADMIN_PHONE, password: 'correct horse battery' },
    });
    expect(crossOrigin.status).toBe(403);
    const failing = createAuthHandler({
      env: () => env,
      fetchImpl: vi.fn(async () =>
        upstreamJson(500, { message: 'boom service-role-test-key' }),
      ) as unknown as typeof fetch,
    });
    const result = await call(failing, {
      method: 'POST',
      url: '/login',
      body: { phone: ADMIN_PHONE, password: 'correct horse battery' },
    });
    expect(result.status).toBe(502);
    expect(JSON.stringify(result.json)).not.toContain('service-role-test-key');
    expect(JSON.stringify(result.json)).not.toContain('correct horse');
  });

  it('logs upstream status and PostgREST code without secrets or personal data', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      // Read-path failure (upstreamRows): message tries to smuggle the
      // service key and a phone number; both must be redacted in the log.
      const failing = createAuthHandler({
        env: () => env,
        fetchImpl: vi.fn(async () =>
          upstreamJson(401, {
            code: '42501',
            message: `permission denied for ${ADMIN_PHONE} with service-role-test-key`,
            details: `Key (phone)=(${ADMIN_PHONE}) already exists.`,
          }),
        ) as unknown as typeof fetch,
      });
      const login = await call(failing, {
        method: 'POST',
        url: '/login',
        body: { phone: ADMIN_PHONE, password: 'correct horse battery' },
      });
      expect(login.status).toBe(502);

      // Registration write-path failure (account insert).
      const mock = mockSupabase();
      const inner = mock.fetchImpl as unknown as (
        url: string,
        init?: RequestInit,
      ) => Promise<Response>;
      const writeFailing = createAuthHandler({
        env: () => env,
        fetchImpl: vi.fn(async (url: string, init?: RequestInit) => {
          if (url.endsWith('/workout_accounts') && init?.method === 'POST')
            return upstreamJson(403, { code: '42501', message: 'permission denied' });
          return inner(url, init);
        }) as unknown as typeof fetch,
      });
      const register = await registerAdmin(writeFailing);
      expect(register.status).toBe(502);

      const logged = errorSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(logged).toContain('status=401');
      expect(logged).toContain('code=42501');
      expect(logged).toContain('POST workout_accounts');
      expect(logged).toContain('status=403');
      expect(logged).not.toContain('service-role-test-key');
      expect(logged).not.toContain(ADMIN_PHONE);
      expect(logged).not.toContain('correct horse');
    } finally {
      errorSpy.mockRestore();
    }
  });
});
