-- Family sync storage for keep-healthy-home.
--
-- Identity model: phone number + self-chosen password, invite-only
-- registration. A phone registers only when it is on the backend allowlist
-- (workout_registration_allowlist, optionally pre-bound to an internal
-- member such as the admin's own row), or — when the relay's optional
-- invite-code switch is configured — by presenting the family invite code.
-- There is no member list anywhere: no API returns member ids, labels or
-- phone numbers. Account login is the gate; no shared access password.
--
-- Passwords are stored only as scrypt hashes (workout_accounts), session
-- tokens only as SHA-256 hashes (workout_sessions). The relay
-- (server/sync-relay.ts) resolves a session to an internal member row and
-- syncs that member's log with a revision counter for compare-and-swap.
--
-- Row level security is enabled with NO policies on every table: the anon
-- and authenticated roles can neither read nor write them. Only the
-- service-role key, held exclusively in the relay server's environment,
-- bypasses RLS. The browser never sees Supabase credentials.

create table if not exists public.workout_state (
  member_id text primary key,
  state jsonb not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.workout_state enable row level security;

-- Internal member registry. display_name is an internal label for the
-- admin only; no API ever returns member ids, names or the member list.
-- Members are created backend-side (admin / allowlist pre-binding) or
-- anonymously through invite-code registration (empty label). Set
-- active=false to disable a member: their sessions stop working, local
-- logs stay on devices.

create table if not exists public.workout_members (
  member_id text primary key,
  display_name text not null,
  created_at timestamptz not null default now(),
  active boolean not null default true
);

alter table public.workout_members enable row level security;

-- Phone-number accounts. phone is stored normalized (mainland 11-digit
-- form, or +<country><number> for international numbers) and is only ever
-- used server-side for login/registration; it is never returned by an API.
-- password_hash is a self-describing scrypt hash
-- (scrypt$N$r$p$salt$hash). failed_count / locked_until implement the
-- login lockout (5 failures -> locked 15 minutes).

create table if not exists public.workout_accounts (
  member_id text primary key,
  phone text unique not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  failed_count int not null default 0,
  locked_until timestamptz
);

alter table public.workout_accounts enable row level security;

-- Login sessions. Only the SHA-256 hash of the bearer token is stored;
-- revoked_at set means the session no longer authenticates.

create table if not exists public.workout_sessions (
  token_hash text primary key,
  member_id text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

alter table public.workout_sessions enable row level security;

create index if not exists workout_sessions_member_id_idx
  on public.workout_sessions (member_id);

-- Registration allowlist, maintained backend-side by the admin. A phone
-- listed here may register; member_id optionally pre-binds the account to
-- an existing internal member (e.g. the admin's own seeded log), and
-- internal_label is copied to that member's label when the row is created.
-- used_at is stamped when the phone registers. Example (run in the SQL
-- editor, never commit real phone numbers):
--   insert into public.workout_registration_allowlist (phone, member_id, internal_label)
--   values ('13800000000', 'm_admin', 'admin')
--   on conflict (phone) do update
--     set member_id = excluded.member_id, internal_label = excluded.internal_label;

create table if not exists public.workout_registration_allowlist (
  phone text primary key,
  member_id text,
  internal_label text,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

alter table public.workout_registration_allowlist enable row level security;

-- Deprecated: binding-code / device-token identity from an earlier design.
-- The table is kept so existing deployments do not lose rows, but the relay
-- no longer reads or writes it. Safe to drop once no device relies on it.

create table if not exists public.workout_bindings (
  id text primary key,
  member_id text not null,
  code_hash text,
  device_token_hash text,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  revoked_at timestamptz,
  label text
);

alter table public.workout_bindings enable row level security;

create index if not exists workout_bindings_code_hash_idx
  on public.workout_bindings (code_hash);
create index if not exists workout_bindings_device_token_hash_idx
  on public.workout_bindings (device_token_hash);
