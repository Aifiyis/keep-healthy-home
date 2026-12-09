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
- **AI or built-in planning.** Choose Anthropic, OpenAI, Google Gemini, DeepSeek or Alibaba Cloud Qwen (Beijing), or use the built-in planner without a key.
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

Choose a provider in **Plan**, enter a model ID or keep its default, then paste that provider's API key. The provider bills your account for the request.

- Anthropic requests go directly from the browser. OpenAI, Google, DeepSeek and Qwen requests use the same-origin relay available via `pnpm dev` and `pnpm preview`.
- For an OpenAI-compatible proxy running on the same computer, select **OpenAI · Local proxy** and enter its **API URL**, **Model ID** and **API key**. Use a base URL such as `http://127.0.0.1:3000/v1` or the full `/chat/completions` URL. Open Hermes from a loopback address to use this option. The proxy URL and key have their own settings, separate from OpenAI's hosted API.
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
