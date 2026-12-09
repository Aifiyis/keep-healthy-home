<p align="center">
  <img src="public/icon-192.png" width="88" height="88" alt="Hermes Workout logo" />
</p>

<h1 align="center">Hermes Workout</h1>

默认使用简体中文。在首次设置顶部或进入应用后的「设置 → 语言」中，可切换到 English。语言偏好仅保存在当前浏览器，切换语言时可继续使用已保存的计划和训练记录。新生成的 AI 计划使用生成时所选的界面语言。

<p align="center">
  A personalised home strength plan, built around your body, injuries and equipment,<br />
  with interactive 3D movement guides and local workout tracking. No Hermes account required.
</p>

<p align="center">
  <a href="https://iamlukethedev.github.io/hermes-workout-app/"><strong>Upstream demo</strong></a> ·
  <a href="#getting-started">Run locally</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <img src="docs/screenshots/today.png" alt="Hermes Workout today screen with the 3D trainer" />
</p>

A short setup asks about your training goals, limitations, equipment, schedule and target muscles. Choose the **built-in planner** for an eight-week offline plan, or use an AI provider with your own API key. Your training log stays in your browser.

<p align="center">
  <img src="docs/screenshots/setup.png" width="49%" alt="Setup wizard: injuries and limitations" />
  <img src="docs/screenshots/plan.png" width="49%" alt="A generated training plan" />
</p>

## Features

- **Personal setup.** About you, goals, injuries and limitations, available equipment, training days and session length. Optional body and equipment photos give the AI planner more context.
- **Muscle coverage.** Select regions on the front and back muscle map in Schedule. Both planners use the same tagged catalogue and check that every selected region is covered by at least one scheduled movement across the rotation.
- **AI or built-in planning.** Choose Anthropic, OpenAI, Google Gemini, DeepSeek, Alibaba Cloud Qwen (Beijing), a third-party OpenAI-compatible relay, or use the built-in planner without a key.
- **Courses.** The standalone `#courses` page includes three local four-week courses and a link to the official Workout Cool catalogue.
- **Injury-aware.** Plans avoid aggravating movements, add personal safety notes and track a 0–10 check-in for your main concern before, after and the morning following each session.
- **Session logging.** Sets, reps and weight, a rest timer per exercise, session notes, and sets that build gradually across the plan.
- **Progress history.** Per-exercise weight charts, weekly summaries and a walking log.
- **3D movement studio.** A rigged human trainer demonstrates library exercises, with orbit, zoom, camera presets, slow motion, pose scrubbing, left/right views and body-region highlights. Exercises without a 3D model get a step-by-step guide.
- **Works everywhere.** WebGL with a CPU fallback renderer, reduced-motion support, and a mobile layout you can add to your home screen.
- **Your data, portable.** Export a JSON backup or a CSV of every set; import the backup on another device.
- **Try it instantly.** Load a sample log from the Progress tab to explore charts and history without training first.

<p align="center">
  <img src="docs/screenshots/studio.png" width="49%" alt="3D movement studio" />
  <img src="docs/screenshots/progress.png" width="49%" alt="Progress charts and session history" />
</p>

## Planning with AI

Choose a provider in **Plan**, pick a common model from the dropdown (or choose **Custom model…** to type any model ID), then paste that provider's API key. Each provider remembers its last chosen model in this browser. The provider bills your account for the request.

- Anthropic requests go directly from the browser. OpenAI, Google, DeepSeek and Qwen requests use the same-origin relay available via `pnpm dev` and `pnpm preview`.
- For an OpenAI-compatible proxy running on the same computer, select **OpenAI · Local proxy** and enter its **API URL**, model and **API key**. Use a base URL such as `http://127.0.0.1:3000/v1` or the full `/chat/completions` URL. Open Hermes from a loopback address to use this option. The proxy URL and key have their own settings, separate from OpenAI's hosted API.
- For a public OpenAI-compatible relay service, select **Third-party relay**, enter its **Relay API URL** (base URL such as `https://example.com/v1`, or the full `/chat/completions` URL) and **API key**, then type the **Model ID** exactly as your relay provider lists it — relay model IDs often differ from official model names, so there is deliberately no model dropdown for the relay. The model ID you type is remembered in this browser. Requests go through the same-origin `/api/plan` relay, which forwards your key to that URL without storing or logging it. Relay URLs must be HTTPS (plain HTTP only to loopback), and private, reserved, metadata and internal addresses — including hostnames resolving to them — are rejected. The relay URL and key stay in this browser only: they are never synced to Supabase and never included in backups, and Settings can forget them.
- AI requests contain your setup answers without your name. Anthropic, OpenAI and Google also receive any photos you supplied. Hermes resizes the photos and removes their metadata before sending.
- Optional saved keys are stored separately per provider in the browser. Settings can forget each key. Training backups exclude these keys.
- The planner builds each prompt from the selected muscles, confirmed equipment, limitations and time budget. Before review, it validates catalogue IDs, scheduled movements and target coverage. **Start this plan** saves the reviewed plan in the browser. The calendar, sessions and progress log use that saved plan without making model calls.

The model's output is validated against a schema before it's used (`src/lib/ai-planner.ts`). The built-in planner lives in `src/lib/builtin-planner.ts`.

## Getting started

Requires Node.js 20.19+ (22 recommended) and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm dev
```

Then open the URL Vite prints (usually http://localhost:5173).

### Scripts

| Command          | What it does                         |
| ---------------- | ------------------------------------ |
| `pnpm dev`       | Start the dev server with hot reload |
| `pnpm build`     | Type-check and build to `dist/`      |
| `pnpm preview`   | Serve the production build locally   |
| `pnpm test`      | Run the unit tests (Vitest)          |
| `pnpm lint`      | Lint with ESLint                     |
| `pnpm typecheck` | Type-check without building          |
| `pnpm format`    | Format with Prettier                 |

## Deployment

The static build supports the built-in planner, the courses page and direct Anthropic requests. OpenAI, Google, DeepSeek and Qwen also need a same-origin `/api/plan` relay. For local use, the Vite development and preview servers include this relay. Asset paths are relative so the static pages also work from a sub-path.

A GitHub Pages workflow is included in `.github/workflows/deploy.yml`. To use it, enable **Settings → Pages → Source: GitHub Actions** in your repository, then push to `main`.

## How data is stored

The whole log, including your setup answers and active plan, is a single JSON document in `localStorage` under the key `hermes-workout:state`. Hermes validates this document with [Zod](https://zod.dev) when it loads or imports it. Remembered keys live under `hermes-workout:<provider>-key`. Clearing browser site data deletes the log and saved keys.

## Family sync (optional)

When the app is served by the Vite dev/preview server, it can sync each person's log across their devices through Supabase tables. Identity is a **phone-number account with a self-chosen password**; registration is **invite-only**. There is no member list anywhere in the UI and no shared access password — account login is the gate, so remove any Basic Auth proxy in front of the deployment and let people log in with their own account. The browser only calls the same-origin relay (`/api/auth/*`, `/api/sync`); it never talks to Supabase directly, never sees Supabase credentials, and never learns member ids or names (Settings shows only the signed-in phone tail digits, e.g. `****1234`, to help confirm the account).

How registration works:

- **Allowlist (primary):** the admin adds a phone number to `workout_registration_allowlist` backend-side, optionally pre-bound to an internal member row (for example the admin's own row holding a seeded log). That person opens the app, registers with their phone number and a password they choose, and lands on their own data.
- **Invite code (optional switch):** if `REGISTRATION_INVITE_CODE_HASH` is configured, anyone presenting the family invite code may self-register with phone + password. Leave it unset to keep registration allowlist-only; rotate the code by changing the hash, or unset it to close self-registration after everyone has joined.

To enable it:

1. Run `supabase/migrations/20261209_workout_state.sql` in your Supabase project. It creates `public.workout_state` (one log row per internal member), `public.workout_members` (internal registry; `display_name` is an admin-only label no API returns), `public.workout_accounts` (phone + scrypt password hash + lockout counters), `public.workout_sessions` (session-token hashes), `public.workout_registration_allowlist`, and the deprecated `public.workout_bindings` (kept for old deployments, no longer used) — all with row level security enabled and **no policies**, so the anon/authenticated roles cannot read or write them.
2. Set these environment variables on the server process only (never in frontend code, build output or git):
   - `SUPABASE_URL` — your project URL, e.g. `https://<project-ref>.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` — the service-role key, which bypasses RLS; treat it as a server secret
   - `REGISTRATION_INVITE_CODE_HASH` — optional; SHA-256 hex hash of the family invite code. Generate it without putting the code in shell history: `echo -n "your invite code" | node scripts/hash-registration-invite-code.mjs`
3. Add the first phone numbers to the allowlist in the Supabase SQL editor (never commit real phone numbers), pre-binding your own number to your internal member row if you seeded its log. Then restart the server and remove any shared-password (Basic Auth) gate in front of it.
4. Each person registers once, then logs in with phone + password on any device ("remember this device" keeps the session 30 days, otherwise 1 day). Sync is automatic (debounced pushes, revision check, conflicts merge session/walk records by id, manual sync button next to the status indicator). Settings offers log out and change password; changing the password signs out other devices.

Admin operations (backend/database side only, nothing is shown in the app):

- Allow a new person to register: insert their normalized phone into `workout_registration_allowlist`, optionally with a pre-bound `member_id` and `internal_label`. They set their own password in the app; you never see it.
- Seed a member's log from an exported backup: insert/upsert their JSON into `workout_state` for that `member_id` before they register, or have them log in first and import the backup in the app so it seeds/merges on sync.
- Forgot password: there is no SMS/email reset. Verify the person out of band, then backend-side set a temporary password hash on their `workout_accounts` row (generate the scrypt hash with the same parameters as `hashPassword` in `server/sync-relay.ts`, e.g. via a one-off Node script using `node:crypto` scrypt N=16384 r=8 p=1, stored as `scrypt$16384$8$1$saltB64$hashB64`), clear `failed_count`/`locked_until`, revoke their `workout_sessions` rows, and give them the temporary password privately to log in and change it in Settings.
- Disable a member entirely with `active = false` in `workout_members`; their sessions stop working and devices keep the local log. Revoke one session by setting `revoked_at = now()` on its `workout_sessions` row.

Security boundaries: passwords are scrypt-hashed with per-password salts, login failures are indistinguishable (unknown phone numbers pay the same hashing cost), 5 consecutive failures lock the account for 15 minutes, and login/registration are rate-limited per address. Registration is capped at 30 accounts. Session tokens are random 32-byte values, hashed at rest. Model API keys are never part of the synced state and are stripped again by both client and relay before storage. Without the environment variables the relay answers `501` and the app stays in local-only mode, so static hosting (GitHub Pages) is unaffected. Note that free Supabase projects pause after about a week without activity; daily use (or any daily request to the relay) keeps the project awake, and a paused project can be resumed from the dashboard without data loss.

## Workout Cool sources

The muscle picker uses the region categories from the [Workout Cool muscle selector](https://github.com/Snouzy/workout-cool/blob/main/src/features/workout-builder/ui/muscle-selection.tsx). The three supplemental video references come from its [public exercise CSV](https://github.com/Snouzy/workout-cool/blob/main/data/sample-exercises.csv), with attribution in [the Workout Cool license](docs/WORKOUT-COOL-LICENSE.txt). Videos play from YouTube on request.

Workout Cool releases its [programmes code](https://github.com/Snouzy/workout-cool/tree/main/src/features/programs) under MIT. The [programme loader](https://github.com/Snouzy/workout-cool/blob/main/src/features/programs/actions/get-program-by-slug.action.ts) reads programme and session records from its database. Hermes includes original course content that can be opened without signing in and links to the official catalogue for Workout Cool courses.

## Project structure

```
src/
  App.tsx                  App shell, state and persistence
  components/              Tabs, modals and the 3D MovementDemo studio
  components/setup/        Setup wizard
  lib/plan.ts              Profile and plan model, schedule and progression rules
  lib/ai-planner.ts        Provider requests and validated catalogue-based plans
  lib/exercise-catalog.ts  Equipment, muscle and demonstration metadata
  lib/builtin-planner.ts   Offline rule-based planner
  lib/training.ts          3D exercise library and date helpers
  lib/storage.ts           localStorage persistence and backup validation
  lib/trainer-rig.ts       Skeletal posing with two-bone inverse kinematics
  lib/software-scene.ts    CPU fallback renderer for the same skinned mesh
public/models/trainer.glb  CC0 rigged human model
tests/                     Vitest unit tests
```

`components/MovementDemo.tsx` owns the studio, lighting and playback. `lib/trainer-rig.ts` drives fixed-length bone rotations with two-bone inverse kinematics, and `lib/software-scene.ts` projects the same posed mesh when WebGL is unavailable. See [docs/3D-ASSETS.md](docs/3D-ASSETS.md) for details on the model.

## Disclaimer

Hermes Workout is a general fitness tool, not medical advice, and AI-generated plans can be wrong. The animations are illustrative demonstrations, not motion-captured clinical instruction or an assessment of your technique, and body-region highlights are approximate. Talk to a doctor or physiotherapist before starting a new exercise programme, especially if you have a history of pain or injury, and stop if anything causes sharp, spreading or increasing pain.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Code is released under the [MIT License](LICENSE). The human model is by [Quaternius](https://quaternius.com) and is [CC0 1.0](public/models/QUATERNIUS-LICENSE.txt).
