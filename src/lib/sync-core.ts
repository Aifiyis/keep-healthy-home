import type { ExtraExercise, Session, State } from './training';

/**
 * Pure helpers shared by the browser sync client and the server relay.
 * Nothing here touches the DOM, storage or the network, so both sides
 * (and the unit tests) can import it safely.
 *
 * Identity model: phone number + self-chosen password, invite-only
 * registration (backend allowlist, or an optional invite-code switch).
 * There is no member list anywhere in the UI; the relay maps a session
 * token to an internal member row server-side. Member ids, labels and
 * phone numbers never reach the browser beyond the signed-in tail digits.
 */

/** Storage keys for the account session (localStorage if remembered, else sessionStorage). */
export const AUTH_TOKEN_KEY = 'hermes-workout:auth-token';
/** Irreversible marker of which account the local log belongs to (SHA-256 of phone). */
export const ACCOUNT_MARKER_KEY = 'hermes-workout:account-marker';
/** Last 4 digits of the signed-in phone, shown only to help confirm the account. */
export const PHONE_TAIL_KEY = 'hermes-workout:phone-tail';

export const MAX_ACCOUNTS = 30;
/** Backwards-compatible alias for the account cap. */
export const MAX_MEMBERS = MAX_ACCOUNTS;

const memberIdPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** Shape check for internal member ids (server-side / admin tooling only). */
export function isValidMemberId(value: unknown): value is string {
  return typeof value === 'string' && memberIdPattern.test(value);
}

const idAlphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** `m_` + 10 random lowercase alphanumerics. Randomness is injectable for tests. */
export function generateMemberId(random: () => number = Math.random): string {
  let suffix = '';
  for (let i = 0; i < 10; i++)
    suffix += idAlphabet[Math.min(idAlphabet.length - 1, Math.floor(random() * idAlphabet.length))];
  return `m_${suffix}`;
}

/**
 * Phone numbers are the account identifier. Normalization strips spaces,
 * hyphens and parentheses and folds a +86 / 0086 / bare-86 country prefix
 * into the 11-digit mainland form. Accepted: mainland mobiles
 * (1[3-9]xxxxxxxxx) or an explicit international number (+ then 8-15
 * digits). Returns null for anything else. The normalized form is what the
 * allowlist and account tables store; it is never returned by any API.
 */
export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let phone = value.replace(/[\s\-()]/g, '');
  if (phone.startsWith('0086')) phone = phone.slice(4);
  else if (phone.startsWith('+86')) phone = phone.slice(3);
  else if (/^86\d{11}$/.test(phone)) phone = phone.slice(2);
  if (/^1[3-9]\d{9}$/.test(phone)) return phone;
  if (/^\+\d{8,15}$/.test(phone)) return phone;
  return null;
}

export function isValidPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128;
}

/** Masked tail for display, e.g. ****1234. Never show more than this. */
export function phoneTail(phone: string): string {
  return `****${phone.slice(-4)}`;
}

/**
 * Irreversible marker tying the local log to an account without storing the
 * phone number: SHA-256 hex of the normalized phone. Used only to detect
 * account switches on one device so logs never merge across accounts
 * silently.
 */
export async function accountMarker(phone: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(phone));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const sensitiveKey = /key|token|secret|password|api_?url|relay_?url|base_?url/i;

/**
 * Deep-copy a value with every object key that looks like a credential removed.
 * Model API keys live outside the training state, so this is a second line of
 * defence: a synced payload must never carry a key, token, secret or password.
 */
export function stripSensitive<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => stripSensitive(item)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (sensitiveKey.test(key)) continue;
      out[key] = stripSensitive(entry);
    }
    return out as T;
  }
  return value;
}

/** True when a log holds nothing worth syncing yet (fresh install, no setup done). */
export function isEmptyState(state: State): boolean {
  return (
    !state.plan &&
    !state.profile &&
    !state.draft &&
    state.sessions.length === 0 &&
    state.walks.length === 0
  );
}

function sessionRank(session: Session): number {
  return session.finishedAt ?? session.startedAt;
}

function doneSets(session: Session): number {
  return [
    ...Object.values(session.sets).flat(),
    ...(session.extra ?? []).flatMap((e) => e.sets),
  ].filter((set) => set.done).length;
}

function extraRank(extra: ExtraExercise): [number, number, number] {
  return [
    extra.sets.filter((set) => set.done).length,
    extra.sets.length,
    extra.sets.filter((set) => set.done).reduce((sum, set) => sum + set.reps, 0),
  ];
}

/**
 * Union extra exercises by id. For the same id, keep the copy with more
 * completed sets, then more sets, then more completed reps; ties keep the
 * later (local) copy. Whole-entry choice avoids resurrecting a deleted set
 * by merging set-by-set.
 */
export function mergeExtra(
  a: ExtraExercise[] | undefined,
  b: ExtraExercise[] | undefined,
): ExtraExercise[] | undefined {
  if (!a?.length && !b?.length) return undefined;
  const byId = new Map<string, ExtraExercise>();
  for (const extra of [...(a ?? []), ...(b ?? [])]) {
    const existing = byId.get(extra.id);
    if (!existing) {
      byId.set(extra.id, extra);
      continue;
    }
    const rank = extraRank(extra);
    const existingRank = extraRank(existing);
    const incomingWins =
      rank[0] > existingRank[0] ||
      (rank[0] === existingRank[0] &&
        (rank[1] > existingRank[1] || (rank[1] === existingRank[1] && rank[2] >= existingRank[2])));
    const chosen = incomingWins ? extra : existing;
    byId.set(extra.id, { ...chosen, name: chosen.name || existing.name || extra.name });
  }
  return [...byId.values()];
}

function mergeSession(a: Session, b: Session): Session {
  const base =
    sessionRank(b) > sessionRank(a) ||
    (sessionRank(b) === sessionRank(a) && doneSets(b) >= doneSets(a))
      ? b
      : a;
  const extra = mergeExtra(a.extra, b.extra);
  return extra ? { ...base, extra } : { ...base, extra: undefined };
}

/**
 * Merge two copies of the same member's log.
 *
 * Sessions and walks merge by id, so records logged on either device survive.
 * The plan/profile bundle follows the newer plan (`plan.createdAt`); with no
 * usable timestamp the server copy wins, per the family sync design. A draft
 * that already appears in the merged sessions is dropped (it was finished on
 * the other device).
 */
export function mergeStates(local: State, server: State): State {
  const sessionsById = new Map<string, Session>();
  for (const session of [...server.sessions, ...local.sessions]) {
    const existing = sessionsById.get(session.id);
    sessionsById.set(session.id, existing ? mergeSession(existing, session) : session);
  }
  const sessions = [...sessionsById.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt || a.id.localeCompare(b.id),
  );

  const walksById = new Map(server.walks.map((walk) => [walk.id, walk]));
  for (const walk of local.walks) walksById.set(walk.id, walk);
  const walks = [...walksById.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );

  const localPlanAt = local.plan?.createdAt ?? -1;
  const serverPlanAt = server.plan?.createdAt ?? -1;
  const newer = localPlanAt > serverPlanAt ? local : server;
  const older = newer === local ? server : local;

  const drafts = [local.draft, server.draft].filter(
    (draft): draft is Session => !!draft && !sessionsById.has(draft.id),
  );
  let draft: Session | null = null;
  for (const candidate of drafts) {
    if (!draft || candidate.id !== draft.id) {
      if (!draft || candidate.startedAt > draft.startedAt) draft = candidate;
    } else {
      draft = mergeSession(draft, candidate);
    }
  }

  return {
    startDate: newer.startDate,
    sessions,
    draft,
    walks,
    name: newer.name ?? older.name,
    profile: newer.profile ?? older.profile,
    plan: newer.plan ?? older.plan,
  };
}

/** Structural equality for JSON-shaped state, used to skip no-op pushes. */
export function statesEqual(a: State, b: State): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
