import {
  createHash,
  randomBytes,
  randomInt,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';
import {
  generateMemberId,
  isValidPassword,
  MAX_ACCOUNTS,
  normalizePhone,
  stripSensitive,
} from '../src/lib/sync-core.ts';

/**
 * Family sync relay backed by Supabase tables.
 *
 * Identity model: phone number + self-chosen password. Registration is
 * invite-only — the phone must be on the backend allowlist
 * (workout_registration_allowlist, optionally pre-bound to an internal
 * member such as the admin's own row), or, when the optional invite-code
 * switch is configured (REGISTRATION_INVITE_CODE_HASH holds the SHA-256
 * hash of a family invite code), present that code. There is no member
 * list anywhere: no API returns member ids, labels or phone numbers.
 * Account login replaces the old shared access-password gate; the relay
 * resolves a session token to an internal member server-side and syncs
 * that member's log with revision compare-and-swap.
 *
 * Passwords are stored only as scrypt hashes (see hashPassword); session
 * tokens only as SHA-256 hashes. The service-role key is read from the
 * server environment only. Model API keys are stripped from every sync
 * payload before storage. Request bodies (which contain passwords) are
 * never logged.
 */

const maxBytes = 1024 * 1024;
const authMaxBytes = 16 * 1024;
// Single PostgREST call budget. Cross-region round-trips are ~0.2s and a
// healthy query answers well under 1s; 10s bounds a hung upstream while
// leaving the client's 30s auth budget room for the remaining writes.
const upstreamTimeoutMs = 10_000;
const sessionRememberMs = 30 * 24 * 60 * 60_000;
const sessionDefaultMs = 24 * 60 * 60_000;
const lockThreshold = 5;
const lockMs = 15 * 60_000;

export type SyncRelayEnv = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** Optional invite-code switch: SHA-256 hex hash of the family invite code. */
  REGISTRATION_INVITE_CODE_HASH?: string;
};

type StateRow = { state: unknown; revision: number; updated_at: string };
type AccountRow = {
  member_id: string;
  phone: string;
  password_hash: string;
  failed_count: number;
  locked_until: string | null;
};
type AllowlistRow = { phone: string; member_id: string | null; internal_label: string | null };
type SessionRow = { member_id: string; expires_at: string };

type RelayContext = {
  base: string;
  headers: Record<string, string>;
};

type RelayOptions = {
  env?: () => SyncRelayEnv;
  fetchImpl?: typeof fetch;
  /** Injectable randomness in [0,1) for member ids (tests). */
  random?: () => number;
  /** Injectable session-token source (tests); default 32 random bytes. */
  newSessionToken?: () => string;
  now?: () => number;
};

function relayContext(env: SyncRelayEnv): RelayContext | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  let base: string;
  try {
    const url = new URL(env.SUPABASE_URL);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    base = url.origin + url.pathname.replace(/\/$/, '');
  } catch {
    return null;
  }
  return {
    base,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
    },
  };
}

function originAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  return (
    !origin || origin === `http://${req.headers.host}` || origin === `https://${req.headers.host}`
  );
}

async function readJsonBody(
  req: IncomingMessage,
  limit: number,
): Promise<{ ok: true; body: unknown } | { ok: false; status: number; error: string }> {
  if (req.headers['content-type'] !== 'application/json')
    return { ok: false, status: 415, error: 'Expected JSON.' };
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const data = Buffer.from(chunk as Buffer);
    size += data.length;
    if (size > limit) return { ok: false, status: 413, error: 'Request is too large.' };
    chunks.push(data);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text.trim()) return { ok: true, body: {} };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON.' };
  }
}

function jsonReply(res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  return (status: number, body: unknown) => {
    if (res.destroyed) return;
    res.statusCode = status;
    res.end(JSON.stringify(body));
  };
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function defaultRandom(): number {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function defaultSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Password hashing: scrypt with N=16384, r=8, p=1, 64-byte derived key and
 * a random 16-byte salt per password. Stored self-describing as
 * `scrypt$N$r$p$saltB64$hashB64` so parameters can be raised later without
 * invalidating existing hashes. Verification is timing-safe.
 */
const scryptAsync = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>;
const scryptParams = { N: 16384, r: 8, p: 1 };
const scryptKeylen = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, scryptKeylen, scryptParams);
  const { N, r, p } = scryptParams;
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (![N, r, p].every((value) => Number.isInteger(value) && value > 0)) return false;
  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(parts[4], 'base64');
    expected = Buffer.from(parts[5], 'base64');
  } catch {
    return false;
  }
  if (salt.length === 0 || expected.length === 0) return false;
  const derived = await scryptAsync(password, salt, expected.length, { N, r, p });
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

/**
 * A syntactically valid scrypt hash of a random throwaway password, checked
 * when the phone number has no account so login timing does not reveal
 * whether an account exists.
 */
const dummyPasswordHash =
  'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

/**
 * Upstream failure observability: log only the HTTP status and the
 * PostgREST error code/message (truncated, digit runs and credential
 * header values redacted) so server logs can diagnose storage failures.
 * Never log the request URL query (contains phone/token-hash filters),
 * request bodies, passwords, tokens or keys. The PostgREST `details`
 * field is deliberately omitted: it can embed row values such as the
 * phone number on a unique-constraint conflict.
 */
function redactForLog(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join('[redacted]');
  }
  return out
    .replace(/\d{7,}/g, '[digits]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, '[email]')
    .slice(0, 200);
}

function operationLabel(method: string, url: string): string {
  let table = 'unknown';
  try {
    table = new URL(url).pathname.split('/').filter(Boolean).pop() ?? 'unknown';
  } catch {
    // Keep 'unknown'; never log the raw URL.
  }
  return `${method} ${table}`;
}

async function logUpstreamFailure(
  method: string,
  url: string,
  headers: Record<string, string>,
  response: Response,
): Promise<void> {
  const secrets = [headers.apikey ?? '', (headers.authorization ?? '').replace(/^Bearer\s+/i, '')];
  let code = '';
  let message = '';
  try {
    const body = (await response.clone().json()) as { code?: unknown; message?: unknown };
    if (typeof body.code === 'string') code = body.code.replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
    if (typeof body.message === 'string') message = redactForLog(body.message, secrets);
  } catch {
    // Non-JSON upstream body: status alone is still useful.
  }
  console.error(
    `[sync-relay] upstream ${operationLabel(method, url)} failed status=${response.status}` +
      (code ? ` code=${code}` : '') +
      (message ? ` message=${JSON.stringify(message)}` : ''),
  );
}

async function fetchUpstream(
  doFetch: typeof fetch,
  url: string,
  headers: Record<string, string>,
  init: RequestInit = {},
): Promise<Response> {
  try {
    return await doFetch(url, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(upstreamTimeoutMs),
    });
  } catch (error) {
    const secrets = [
      headers.apikey ?? '',
      (headers.authorization ?? '').replace(/^Bearer\s+/i, ''),
    ];
    const name = error instanceof Error ? error.name : 'Error';
    const message = error instanceof Error ? redactForLog(error.message, secrets) : '';
    console.error(
      `[sync-relay] upstream ${operationLabel(init.method ?? 'GET', url)} network error name=${name}` +
        (message ? ` message=${JSON.stringify(message)}` : ''),
    );
    throw new Error('upstream', { cause: error });
  }
}

async function upstreamRows<T>(
  doFetch: typeof fetch,
  url: string,
  headers: Record<string, string>,
  init: RequestInit = {},
): Promise<T[]> {
  const upstream = await fetchUpstream(doFetch, url, headers, init);
  if (!upstream.ok) {
    await logUpstreamFailure(init.method ?? 'GET', url, headers, upstream);
    throw new Error('upstream');
  }
  return (await upstream.json()) as T[];
}

/** Internal member must exist and be active; labels never leave the server. */
async function memberActive(
  doFetch: typeof fetch,
  context: RelayContext,
  memberId: string,
): Promise<boolean> {
  const rows = await upstreamRows<{ member_id: string }>(
    doFetch,
    `${context.base}/rest/v1/workout_members?member_id=eq.${encodeURIComponent(memberId)}&active=eq.true&select=member_id`,
    context.headers,
  );
  return rows.length > 0;
}

/** Resolve a bearer session token to its internal member, or null. */
async function sessionMember(
  doFetch: typeof fetch,
  context: RelayContext,
  req: IncomingMessage,
  now: () => number,
): Promise<string | null> {
  const authorization = req.headers.authorization ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return null;
  const rows = await upstreamRows<SessionRow>(
    doFetch,
    `${context.base}/rest/v1/workout_sessions?token_hash=eq.${sha256Hex(token)}&revoked_at=is.null&select=member_id,expires_at`,
    context.headers,
  );
  const session = rows[0];
  if (!session || Date.parse(session.expires_at) <= now()) return null;
  if (!(await memberActive(doFetch, context, session.member_id))) return null;
  return session.member_id;
}

function bearerToken(req: IncomingMessage): string {
  const authorization = req.headers.authorization ?? '';
  return authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
}

/** Basic per-address rate limit for auth endpoints: 30 attempts / 10 min. */
function makeRateLimiter(now: () => number) {
  const attempts = new Map<string, { count: number; windowStart: number }>();
  return (address: string): boolean => {
    const entry = attempts.get(address);
    if (!entry || now() - entry.windowStart >= 10 * 60_000) {
      attempts.set(address, { count: 1, windowStart: now() });
      return true;
    }
    entry.count += 1;
    return entry.count <= 30;
  };
}

/**
 * Account endpoints, mounted at /api/auth:
 *   POST /register        { phone, password, inviteCode? }
 *   POST /login           { phone, password, remember } -> { token, expiresAt }
 *   POST /logout          (Bearer) revoke the current session
 *   GET  /me              (Bearer) -> { authenticated, expiresAt }
 *   POST /change-password (Bearer) { currentPassword, newPassword }
 * Responses never contain member ids, labels or other members' information.
 */
export function createAuthHandler(options: RelayOptions = {}) {
  const readEnv = options.env ?? (() => process.env);
  const doFetch = options.fetchImpl ?? fetch;
  const random = options.random ?? defaultRandom;
  const newSessionToken = options.newSessionToken ?? defaultSessionToken;
  const now = options.now ?? Date.now;
  const rateLimit = makeRateLimiter(now);

  async function issueSession(
    context: RelayContext,
    memberId: string,
    remember: boolean,
  ): Promise<{ token: string; expiresAt: string }> {
    const token = newSessionToken();
    const expiresAt = new Date(now() + (remember ? sessionRememberMs : sessionDefaultMs));
    await upstreamRows(doFetch, `${context.base}/rest/v1/workout_sessions`, context.headers, {
      method: 'POST',
      headers: { prefer: 'return=representation' },
      body: JSON.stringify({
        token_hash: sha256Hex(token),
        member_id: memberId,
        expires_at: expiresAt.toISOString(),
      }),
    });
    return { token, expiresAt: expiresAt.toISOString() };
  }

  return async function auth(req: IncomingMessage, res: ServerResponse) {
    const reply = jsonReply(res);
    if (!originAllowed(req)) return reply(403, { error: 'Use sync from the same site.' });
    const path = (req.url ?? '/').split('?')[0];
    const known = ['/register', '/login', '/logout', '/me', '/change-password'];
    if (!known.includes(path)) return reply(404, { error: 'not_found' });
    const context = relayContext(readEnv());
    if (!context) return reply(501, { error: 'Sync is not configured on this server.' });
    const { base, headers } = context;

    try {
      if (path === '/me') {
        if (req.method !== 'GET') return reply(405, { error: 'Use GET.' });
        const token = bearerToken(req);
        if (!token) return reply(401, { error: 'unauthorized' });
        const rows = await upstreamRows<SessionRow>(
          doFetch,
          `${base}/rest/v1/workout_sessions?token_hash=eq.${sha256Hex(token)}&revoked_at=is.null&select=member_id,expires_at`,
          headers,
        );
        const session = rows[0];
        if (
          !session ||
          Date.parse(session.expires_at) <= now() ||
          !(await memberActive(doFetch, context, session.member_id))
        )
          return reply(401, { error: 'unauthorized' });
        return reply(200, { authenticated: true, expiresAt: session.expires_at });
      }

      if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });
      const address = req.socket?.remoteAddress ?? 'unknown';
      if ((path === '/login' || path === '/register') && !rateLimit(address))
        return reply(429, {
          error: 'too_many_attempts',
          message: '尝试次数过多，请稍后再试。',
        });
      const parsed = await readJsonBody(req, authMaxBytes);
      if (!parsed.ok) return reply(parsed.status, { error: parsed.error });
      const body = (parsed.body ?? {}) as Record<string, unknown>;

      if (path === '/logout') {
        const token = bearerToken(req);
        if (!token) return reply(401, { error: 'unauthorized' });
        await upstreamRows(
          doFetch,
          `${base}/rest/v1/workout_sessions?token_hash=eq.${sha256Hex(token)}&revoked_at=is.null`,
          headers,
          {
            method: 'PATCH',
            headers: { prefer: 'return=representation' },
            body: JSON.stringify({ revoked_at: new Date(now()).toISOString() }),
          },
        );
        return reply(200, { ok: true });
      }

      if (path === '/change-password') {
        const memberId = await sessionMember(doFetch, context, req, now);
        if (!memberId) return reply(401, { error: 'unauthorized' });
        if (!isValidPassword(body.newPassword))
          return reply(400, {
            error: 'invalid_password',
            message: '密码至少 8 位。',
          });
        const accounts = await upstreamRows<AccountRow>(
          doFetch,
          `${base}/rest/v1/workout_accounts?member_id=eq.${encodeURIComponent(memberId)}&select=member_id,phone,password_hash,failed_count,locked_until`,
          headers,
        );
        const account = accounts[0];
        const currentOk =
          typeof body.currentPassword === 'string' &&
          account &&
          (await verifyPassword(body.currentPassword, account.password_hash));
        if (!currentOk)
          return reply(401, {
            error: 'invalid_credentials',
            message: '当前密码不正确。',
          });
        await upstreamRows(
          doFetch,
          `${base}/rest/v1/workout_accounts?member_id=eq.${encodeURIComponent(memberId)}`,
          headers,
          {
            method: 'PATCH',
            headers: { prefer: 'return=representation' },
            body: JSON.stringify({
              password_hash: await hashPassword(body.newPassword),
              failed_count: 0,
              locked_until: null,
            }),
          },
        );
        // Revoke every other session; the current one stays signed in.
        await upstreamRows(
          doFetch,
          `${base}/rest/v1/workout_sessions?member_id=eq.${encodeURIComponent(memberId)}&token_hash=neq.${sha256Hex(bearerToken(req))}&revoked_at=is.null`,
          headers,
          {
            method: 'PATCH',
            headers: { prefer: 'return=representation' },
            body: JSON.stringify({ revoked_at: new Date(now()).toISOString() }),
          },
        );
        return reply(200, { ok: true });
      }

      const phone = normalizePhone(body.phone);
      if (!phone) return reply(400, { error: 'invalid_phone', message: '请输入正确的手机号。' });

      if (path === '/register') {
        if (!isValidPassword(body.password))
          return reply(400, { error: 'invalid_password', message: '密码至少 8 位。' });

        // The three read-only checks are independent; run them concurrently
        // so registration costs one cross-region round-trip instead of
        // three. Error precedence below is unchanged.
        const [existing, accounts, allowlist] = await Promise.all([
          upstreamRows<{ member_id: string }>(
            doFetch,
            `${base}/rest/v1/workout_accounts?phone=eq.${encodeURIComponent(phone)}&select=member_id`,
            headers,
          ),
          upstreamRows<{ member_id: string }>(
            doFetch,
            `${base}/rest/v1/workout_accounts?select=member_id`,
            headers,
          ),
          upstreamRows<AllowlistRow>(
            doFetch,
            `${base}/rest/v1/workout_registration_allowlist?phone=eq.${encodeURIComponent(phone)}&select=phone,member_id,internal_label`,
            headers,
          ),
        ]);
        if (existing.length > 0)
          return reply(409, {
            error: 'registration_conflict',
            message: '无法完成注册，请确认手机号，或直接登录。',
          });
        if (accounts.length >= MAX_ACCOUNTS)
          return reply(409, {
            error: 'member_limit',
            message: `账号数量已达上限（${MAX_ACCOUNTS}），请联系管理员。`,
          });
        let memberId: string;
        let internalLabel = '';
        if (allowlist[0]) {
          // Invite-only path: optionally pre-bound to an internal member
          // (e.g. the admin's own row holding a seeded log).
          memberId = allowlist[0].member_id ?? generateMemberId(random);
          internalLabel = allowlist[0].internal_label ?? '';
        } else {
          // Optional invite-code switch: only when the admin configured a
          // code hash, and only on a timing-safe hash match.
          const configured = readEnv().REGISTRATION_INVITE_CODE_HASH?.trim().toLowerCase();
          const presented =
            typeof body.inviteCode === 'string' && body.inviteCode
              ? sha256Hex(body.inviteCode)
              : '';
          const matches =
            !!configured &&
            /^[0-9a-f]{64}$/.test(configured) &&
            presented.length === configured.length &&
            timingSafeEqual(Buffer.from(presented), Buffer.from(configured));
          if (!matches)
            return reply(403, {
              error: 'registration_not_allowed',
              message: '该手机号暂未开通注册，请联系管理员，或填写邀请码。',
            });
          memberId = generateMemberId(random);
        }

        // Ensure the internal member row exists (pre-bound rows may already).
        const memberInsert = await fetchUpstream(
          doFetch,
          `${base}/rest/v1/workout_members`,
          headers,
          {
            method: 'POST',
            headers: { prefer: 'return=representation' },
            body: JSON.stringify({ member_id: memberId, display_name: internalLabel }),
          },
        );
        if (!memberInsert.ok && memberInsert.status !== 409) {
          await logUpstreamFailure(
            'POST',
            `${base}/rest/v1/workout_members`,
            headers,
            memberInsert,
          );
          throw new Error('upstream');
        }

        const accountInsert = await fetchUpstream(
          doFetch,
          `${base}/rest/v1/workout_accounts`,
          headers,
          {
            method: 'POST',
            headers: { prefer: 'return=representation' },
            body: JSON.stringify({
              member_id: memberId,
              phone,
              password_hash: await hashPassword(body.password),
            }),
          },
        );
        if (accountInsert.status === 409)
          return reply(409, {
            error: 'registration_conflict',
            message: '无法完成注册，请确认手机号，或直接登录。',
          });
        if (!accountInsert.ok) {
          await logUpstreamFailure(
            'POST',
            `${base}/rest/v1/workout_accounts`,
            headers,
            accountInsert,
          );
          throw new Error('upstream');
        }

        if (allowlist[0]) {
          await upstreamRows(
            doFetch,
            `${base}/rest/v1/workout_registration_allowlist?phone=eq.${encodeURIComponent(phone)}`,
            headers,
            {
              method: 'PATCH',
              headers: { prefer: 'return=representation' },
              body: JSON.stringify({ used_at: new Date(now()).toISOString() }),
            },
          );
        }
        const session = await issueSession(context, memberId, body.remember !== false);
        return reply(201, { token: session.token, expiresAt: session.expiresAt });
      }

      // POST /login — every credential failure is the same 401, and a
      // missing account still pays the scrypt cost via the dummy hash.
      const password = typeof body.password === 'string' ? body.password : '';
      const accounts = await upstreamRows<AccountRow>(
        doFetch,
        `${base}/rest/v1/workout_accounts?phone=eq.${encodeURIComponent(phone)}&select=member_id,phone,password_hash,failed_count,locked_until`,
        headers,
      );
      const account = accounts[0];
      if (account?.locked_until && Date.parse(account.locked_until) > now())
        return reply(429, {
          error: 'account_locked',
          message: '尝试次数过多，账号已暂时锁定，请 15 分钟后再试。',
        });
      const passwordOk = await verifyPassword(
        password,
        account?.password_hash ?? dummyPasswordHash,
      );
      if (!account || !passwordOk) {
        if (account) {
          const failed = account.failed_count + 1;
          await upstreamRows(
            doFetch,
            `${base}/rest/v1/workout_accounts?member_id=eq.${encodeURIComponent(account.member_id)}`,
            headers,
            {
              method: 'PATCH',
              headers: { prefer: 'return=representation' },
              body: JSON.stringify({
                failed_count: failed,
                locked_until:
                  failed >= lockThreshold ? new Date(now() + lockMs).toISOString() : null,
              }),
            },
          );
        }
        return reply(401, {
          error: 'invalid_credentials',
          message: '手机号或密码不正确。',
        });
      }
      if (!(await memberActive(doFetch, context, account.member_id)))
        return reply(401, {
          error: 'invalid_credentials',
          message: '手机号或密码不正确。',
        });
      await upstreamRows(
        doFetch,
        `${base}/rest/v1/workout_accounts?member_id=eq.${encodeURIComponent(account.member_id)}`,
        headers,
        {
          method: 'PATCH',
          headers: { prefer: 'return=representation' },
          body: JSON.stringify({
            failed_count: 0,
            locked_until: null,
            last_login_at: new Date(now()).toISOString(),
          }),
        },
      );
      const session = await issueSession(context, account.member_id, body.remember === true);
      return reply(200, { token: session.token, expiresAt: session.expiresAt });
    } catch {
      // Never echo upstream details, passwords or credentials to the browser.
      return reply(502, { error: 'Sync storage is unavailable.' });
    }
  };
}

/**
 * GET/PUT /api/sync — bearer session token identifies the internal member;
 * the response never contains member id, label or phone number.
 */
export function createSyncHandler(options: RelayOptions = {}) {
  const readEnv = options.env ?? (() => process.env);
  const doFetch = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;

  return async function sync(req: IncomingMessage, res: ServerResponse) {
    const reply = jsonReply(res);
    if (!originAllowed(req)) return reply(403, { error: 'Use sync from the same site.' });
    // Old /api/sync/:memberId paths are gone; identity comes from the session.
    const path = (req.url ?? '/').split('?')[0];
    if (path !== '/' && path !== '') return reply(404, { error: 'not_found' });

    const context = relayContext(readEnv());
    if (!context) return reply(501, { error: 'Sync is not configured on this server.' });
    const { base, headers } = context;

    let memberId: string | null;
    try {
      memberId = await sessionMember(doFetch, context, req, now);
    } catch {
      return reply(502, { error: 'Sync storage is unavailable.' });
    }
    if (!memberId) return reply(401, { error: 'unauthorized' });

    const table = `${base}/rest/v1/workout_state`;
    const memberFilter = `member_id=eq.${encodeURIComponent(memberId)}`;
    const fetchLatest = async (): Promise<StateRow | null> => {
      const rows = await upstreamRows<StateRow>(
        doFetch,
        `${table}?${memberFilter}&select=state,revision,updated_at`,
        headers,
      );
      return rows[0] ?? null;
    };
    const present = (row: StateRow | null) =>
      row
        ? { state: row.state, revision: row.revision, updatedAt: row.updated_at }
        : { state: null, revision: 0, updatedAt: null };

    try {
      if (req.method === 'GET') return reply(200, present(await fetchLatest()));
      if (req.method !== 'PUT') return reply(405, { error: 'Use GET or PUT.' });
      const parsed = await readJsonBody(req, maxBytes);
      if (!parsed.ok) return reply(parsed.status, { error: parsed.error });
      const body = parsed.body as { state?: unknown; baseRevision?: unknown } | null;
      if (
        !body ||
        !body.state ||
        typeof body.state !== 'object' ||
        Array.isArray(body.state) ||
        typeof body.baseRevision !== 'number' ||
        !Number.isInteger(body.baseRevision) ||
        body.baseRevision < 0
      )
        return reply(400, { error: 'Expected { state, baseRevision }.' });

      const state = stripSensitive(body.state);
      const baseRevision = body.baseRevision;
      const updatedAt = new Date(now()).toISOString();

      if (baseRevision === 0) {
        // First write: insert revision 1. A primary-key conflict means
        // another device seeded first; report it as a CAS conflict with
        // the winning row so the client can merge.
        const upstream = await fetchUpstream(doFetch, table, headers, {
          method: 'POST',
          headers: { prefer: 'return=representation' },
          body: JSON.stringify({
            member_id: memberId,
            state,
            revision: 1,
            updated_at: updatedAt,
          }),
        });
        if (upstream.status === 409) return reply(409, present(await fetchLatest()));
        if (!upstream.ok) {
          await logUpstreamFailure('POST', table, headers, upstream);
          throw new Error('upstream');
        }
        const rows = (await upstream.json()) as StateRow[];
        return reply(200, present(rows[0] ?? { state, revision: 1, updated_at: updatedAt }));
      }

      // Compare-and-swap: the revision filter makes the update land only if
      // nobody else wrote since the client's base revision.
      const rows = await upstreamRows<StateRow>(
        doFetch,
        `${table}?${memberFilter}&revision=eq.${baseRevision}`,
        headers,
        {
          method: 'PATCH',
          headers: { prefer: 'return=representation' },
          body: JSON.stringify({ state, revision: baseRevision + 1, updated_at: updatedAt }),
        },
      );
      if (rows.length === 0) return reply(409, present(await fetchLatest()));
      return reply(200, present(rows[0]));
    } catch {
      // Never echo upstream details or credentials to the browser.
      return reply(502, { error: 'Sync storage is unavailable.' });
    }
  };
}

function notFoundHandler(_req: IncomingMessage, res: ServerResponse) {
  jsonReply(res)(404, { error: 'not_found' });
}

export function syncRelay(): Plugin {
  const guard =
    (handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>) =>
    (req: IncomingMessage, res: ServerResponse) => {
      void handler(req, res).catch(() => {
        if (res.destroyed || res.writableEnded) return;
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'Could not read the sync request.' }));
      });
    };
  const sync = guard(createSyncHandler());
  const auth = guard(createAuthHandler());
  const mount = (middlewares: {
    use: (path: string, handler: (req: IncomingMessage, res: ServerResponse) => void) => void;
  }) => {
    middlewares.use('/api/sync', sync);
    middlewares.use('/api/auth', auth);
    // Removed identity surfaces: no member list, no binding codes.
    middlewares.use('/api/members', notFoundHandler);
    middlewares.use('/api/bind', notFoundHandler);
    middlewares.use('/api/profile/create', notFoundHandler);
  };
  return {
    name: 'hermes-sync-relay',
    configureServer(server) {
      mount(server.middlewares);
    },
    configurePreviewServer(server) {
      mount(server.middlewares);
    },
  };
}
