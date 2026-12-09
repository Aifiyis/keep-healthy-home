import { parseState } from './storage';
import { isEmptyState, mergeStates, statesEqual, stripSensitive } from './sync-core';
import { initialState, type State } from './training';

/**
 * Browser side of family sync.
 *
 * Identity is a phone-number account: the relay maps the session token to
 * an internal member row, so the browser never learns or shows a member
 * list or names (only the signed-in phone tail, kept locally).
 * localStorage stays the offline cache; the server copy (via the same-origin
 * /api/sync relay) is the shared truth across devices. Writes are debounced,
 * carry the revision they were based on, and merge on conflict instead of
 * overwriting. When the relay reports sync is not configured (501) — static
 * hosting such as GitHub Pages — the engine settles into local-only mode and
 * the app behaves exactly as before.
 */

export type SyncStatus =
  | { kind: 'local' }
  | { kind: 'syncing' }
  | { kind: 'synced'; at: number }
  | { kind: 'offline' }
  | { kind: 'signed-out' };

type ServerCopy = { state: State | null; revision: number; updatedAt: string | null };

export type SyncEngineOptions = {
  /** Session token issued by /api/auth/login or /api/auth/register. */
  authToken: string;
  /** Current local log, read fresh at push time. */
  getLocal: () => State;
  /** Adopt a state that came from (or was merged with) the server. */
  applyRemote: (state: State) => void;
  onStatus: (status: SyncStatus) => void;
  /**
   * Whether an existing local log may seed an empty server row. True when
   * the local log belongs to the signed-in account (or the user confirmed
   * merging it in); false starts clean instead of crossing accounts.
   */
  seedLocal?: boolean;
  /** Called when the session token is rejected (expired / revoked). */
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
  debounceMs?: number;
};

const requestTimeoutMs = 8_000;
/**
 * Auth requests get a longer budget: register/login chain several
 * cross-region database round-trips plus scrypt hashing server-side,
 * which can exceed the sync budget on slow links.
 */
export const authRequestTimeoutMs = 30_000;
/**
 * Pause before the single automatic auth retry. The hosting machine
 * auto-pauses when idle and its first wake-up can drop or stall the
 * request; by the retry the machine is up.
 */
export const authRetryDelayMs = 1_000;

export class SyncEngine {
  private readonly options: SyncEngineOptions;
  private readonly doFetch: typeof fetch;
  private revision = 0;
  private dirty = false;
  private localMode = false;
  private unauthorized = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private disposed = false;

  constructor(options: SyncEngineOptions) {
    this.options = options;
    this.doFetch = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  get isDirty() {
    return this.dirty;
  }

  private setStatus(status: SyncStatus) {
    if (!this.disposed) this.options.onStatus(status);
  }

  private async request(method: 'GET' | 'PUT', body?: unknown): Promise<Response> {
    return this.doFetch('/api/sync', {
      method,
      headers: {
        authorization: `Bearer ${this.options.authToken}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
  }

  private async pull(): Promise<ServerCopy | 'local' | 'unauthorized'> {
    const response = await this.request('GET');
    if (response.status === 501) return 'local';
    if (response.status === 401) return 'unauthorized';
    if (!response.ok) throw new Error(`sync pull failed: ${response.status}`);
    const data = (await response.json()) as {
      state: unknown;
      revision: number;
      updatedAt: string | null;
    };
    return {
      state: data.state ? parseState(data.state) : null,
      revision: data.revision,
      updatedAt: data.updatedAt,
    };
  }

  /** Initial reconciliation when the app opens or the identity changes. */
  async start(): Promise<void> {
    if (this.localMode) return;
    this.setStatus({ kind: 'syncing' });
    try {
      const server = await this.pull();
      if (server === 'local') return this.enterLocalMode();
      if (server === 'unauthorized') return this.enterUnauthorized();
      const local = this.options.getLocal();
      this.revision = server.revision;

      if (!server.state) {
        if (this.options.seedLocal === false) {
          // Fresh identity with no server log yet: start clean rather than
          // copying a previous identity's local log across.
          if (!isEmptyState(local)) this.options.applyRemote(initialState());
          this.setStatus({ kind: 'synced', at: Date.now() });
          return;
        }
        if (isEmptyState(local)) {
          this.setStatus({ kind: 'synced', at: Date.now() });
          return;
        }
        this.dirty = true;
        await this.push();
        return;
      }

      if (isEmptyState(local)) {
        this.options.applyRemote(server.state);
        this.setStatus({ kind: 'synced', at: Date.now() });
        return;
      }

      const merged = mergeStates(local, server.state);
      if (!statesEqual(merged, local)) this.options.applyRemote(merged);
      if (statesEqual(merged, server.state)) {
        this.setStatus({ kind: 'synced', at: Date.now() });
      } else {
        this.dirty = true;
        await this.push();
      }
    } catch {
      // Offline or relay unreachable: keep the local log, retry on next save.
      this.dirty = true;
      this.setStatus({ kind: 'offline' });
    }
  }

  /** Note a local change and schedule a debounced push. */
  markDirty() {
    if (this.localMode || this.unauthorized || this.disposed) return;
    this.dirty = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.push(), this.options.debounceMs ?? 2_000);
  }

  /** Push now (page hidden, back online, manual sync). Safe to call anytime. */
  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.dirty) await this.push();
  }

  /** Manual sync: pull, merge, then push whatever the server is missing. */
  async syncNow(): Promise<void> {
    if (this.localMode) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.start();
    if (this.dirty) await this.push();
  }

  dispose() {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private enterUnauthorized() {
    // Session expired/revoked: keep the local log untouched and let the UI
    // UI ask for login again. Never fall back to some default identity.
    this.unauthorized = true;
    this.dirty = false;
    this.setStatus({ kind: 'signed-out' });
    this.options.onUnauthorized?.();
  }

  private enterLocalMode() {
    this.localMode = true;
    this.dirty = false;
    this.setStatus({ kind: 'local' });
  }

  private async push(): Promise<void> {
    if (this.localMode || this.unauthorized || this.disposed) return;
    if (this.inFlight) {
      // Coalesce: wait for the current push, then push again if still dirty.
      await this.inFlight.catch(() => undefined);
      if (this.dirty && !this.localMode) return this.push();
      return;
    }
    const run = this.pushOnce(false);
    this.inFlight = run;
    try {
      await run;
    } finally {
      if (this.inFlight === run) this.inFlight = null;
    }
  }

  private async pushOnce(isRetryAfterMerge: boolean): Promise<void> {
    this.setStatus({ kind: 'syncing' });
    const snapshot = this.options.getLocal();
    try {
      const response = await this.request('PUT', {
        state: stripSensitive(snapshot),
        baseRevision: this.revision,
      });
      if (response.status === 501) return this.enterLocalMode();
      if (response.status === 401) return this.enterUnauthorized();
      if (response.status === 409) {
        const data = (await response.json()) as {
          state: unknown;
          revision: number;
          updatedAt: string | null;
        };
        const serverState = data.state ? parseState(data.state) : null;
        this.revision = data.revision;
        if (serverState) {
          const merged = mergeStates(this.options.getLocal(), serverState);
          if (!statesEqual(merged, this.options.getLocal())) this.options.applyRemote(merged);
          if (statesEqual(merged, serverState)) {
            this.dirty = false;
            this.setStatus({ kind: 'synced', at: Date.now() });
            return;
          }
        }
        this.dirty = true;
        if (!isRetryAfterMerge) return this.pushOnce(true);
        this.setStatus({ kind: 'offline' });
        return;
      }
      if (!response.ok) throw new Error(`sync push failed: ${response.status}`);
      const data = (await response.json()) as { revision: number };
      this.revision = data.revision;
      // Only clear dirty if nothing changed while the request was in flight.
      this.dirty = !statesEqual(snapshot, this.options.getLocal());
      this.setStatus(this.dirty ? { kind: 'syncing' } : { kind: 'synced', at: Date.now() });
      if (this.dirty) this.markDirty();
    } catch {
      this.dirty = true;
      this.setStatus({ kind: 'offline' });
    }
  }
}

export type AuthResult =
  | { ok: true; token: string; expiresAt: string }
  | {
      ok: false;
      error:
        | 'invalid_credentials'
        | 'account_locked'
        | 'registration_not_allowed'
        | 'registration_conflict'
        | 'invalid_phone'
        | 'invalid_password'
        | 'member_limit'
        | 'too_many_attempts'
        | 'local'
        | 'unavailable';
      message?: string;
    };

async function authRequest(
  path: string,
  body: unknown,
  fetchImpl: typeof fetch,
  token?: string,
): Promise<{ status: number; data: Record<string, unknown> } | null> {
  // One automatic retry on network-layer failure only (fetch threw or
  // timed out): the hosting machine auto-pauses when idle and waking it
  // can stall the first request past the timeout. Any HTTP response —
  // including 4xx business errors — is final and never retried. If a
  // register actually succeeded server-side but its response was lost,
  // the retry surfaces registration_conflict, whose copy already tells
  // the user to log in directly.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetchImpl(path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(authRequestTimeoutMs),
      });
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      return { status: response.status, data };
    } catch {
      if (attempt === 0)
        await new Promise((resolve) => setTimeout(resolve, authRetryDelayMs));
    }
  }
  return null;
}

function toAuthResult(
  result: { status: number; data: Record<string, unknown> } | null,
): AuthResult {
  if (!result) return { ok: false, error: 'unavailable' };
  if (result.status === 501 || result.status === 404) return { ok: false, error: 'local' };
  const { token, expiresAt, error, message } = result.data as {
    token?: string;
    expiresAt?: string;
    error?: string;
    message?: string;
  };
  if ((result.status === 200 || result.status === 201) && token && expiresAt)
    return { ok: true, token, expiresAt };
  const known = [
    'invalid_credentials',
    'account_locked',
    'registration_not_allowed',
    'registration_conflict',
    'invalid_phone',
    'invalid_password',
    'member_limit',
    'too_many_attempts',
  ] as const;
  const code = known.find((entry) => entry === error);
  return { ok: false, error: code ?? 'unavailable', message };
}

/** Log in with phone + password. Errors never reveal whether the phone exists. */
export async function loginAccount(
  phone: string,
  password: string,
  remember: boolean,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<AuthResult> {
  return toAuthResult(
    await authRequest('/api/auth/login', { phone, password, remember }, fetchImpl),
  );
}

/**
 * Register with phone + self-chosen password. The phone must be on the
 * backend allowlist, or carry a valid family invite code when that switch
 * is enabled server-side.
 */
export async function registerAccount(
  phone: string,
  password: string,
  inviteCode: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<AuthResult> {
  return toAuthResult(
    await authRequest(
      '/api/auth/register',
      { phone, password, ...(inviteCode.trim() ? { inviteCode: inviteCode.trim() } : {}) },
      fetchImpl,
    ),
  );
}

/** Revoke the current session server-side. Best effort; local sign-out proceeds anyway. */
export async function logoutAccount(
  token: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<void> {
  await authRequest('/api/auth/logout', {}, fetchImpl, token);
}

export type ChangePasswordResult =
  | { ok: true }
  | {
      ok: false;
      error: 'invalid_credentials' | 'invalid_password' | 'local' | 'unavailable';
      message?: string;
    };

export async function changePassword(
  token: string,
  currentPassword: string,
  newPassword: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<ChangePasswordResult> {
  const result = await authRequest(
    '/api/auth/change-password',
    { currentPassword, newPassword },
    fetchImpl,
    token,
  );
  if (!result) return { ok: false, error: 'unavailable' };
  if (result.status === 501 || result.status === 404) return { ok: false, error: 'local' };
  if (result.status === 200) return { ok: true };
  const { error, message } = result.data as { error?: string; message?: string };
  if (error === 'invalid_credentials' || error === 'invalid_password')
    return { ok: false, error, message };
  return { ok: false, error: 'unavailable', message };
}

/**
 * Is account sync configured on this server? An unauthenticated probe:
 * 401 means the relay is live and wants login; 501/404 means local-only
 * hosting. Network failure is 'unknown' — the app stays usable locally.
 */
export async function probeSync(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<'configured' | 'local' | 'unknown'> {
  try {
    const response = await fetchImpl('/api/auth/me', {
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    if (response.status === 401) return 'configured';
    if (response.status === 501 || response.status === 404) return 'local';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}
