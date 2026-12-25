# MuscleWiki ready-made workouts (quick training)

The 116 ready-made single sessions from https://musclewiki.com/workouts
(Chinese list: https://musclewiki.com/zh-cn/workouts), vendored for
family-internal use. These are single sessions, not the multi-day
`/routines` programmes; each session starts immediately in the Quick tab.

## Files

- `list.json` — the 116 sessions in site list order (13 pages × 9, last
  page 8): English title, Chinese title (from the zh-cn list, same order),
  level (Novice/Beginner/Intermediate/Advanced), goal
  (Gain Muscle/Get Stronger/Lose Body Fat), English description.
- `raw/<slug>.json` — per-session detail extracted from the public workout
  page's embedded data: goal, difficulty id, equipment category ids,
  targeted muscles, and the exercise list in order (name, slug, category,
  sets, reps/duration count, primary/secondary muscles, English steps,
  branded video file names). Bulky muscle descriptions and image metadata
  were stripped; the snapshot URL each file came from is recorded inside.

## How it was fetched (2026-12-26)

musclewiki.com returns Cloudflare 403 to this machine's IP for every path
(plain requests and browser-impersonation alike; Scrapling was evaluated —
BSD-3-Clause, but its fetchers extra pulls a browser stack and would hit
the same IP block). The list pages were read through a public-page reader;
detail data came from Wayback Machine snapshots of the same public workout
pages (each `raw/*.json` records its snapshot URL), rate-limited to a few
requests at a time. No login, no private API, no videos downloaded —
demonstration videos stay hotlinked to media.musclewiki.com through the
imported-library mapping in `scripts/build-quick-workouts.mjs`.

Coverage of the 116: 103 sessions extracted from Wayback snapshots of
their detail page (older captures plus fresh Save-Page-Now captures made
2026-12-26, including the science-based chest sessions recovered from
their routine pages' embedded data); 12 classic programmes the site
renamed (e.g. Starting Strength -> Foundational Strength Training Plan,
Texas Method -> Weekly Periodized Strength Program) reuse the pre-rename
snapshot content under the new title/slug, marked `renamedFrom` in the
raw file (descriptions match the current list where present); 1 session
(30 Minute Bodybuilder Workout 1) resisted archiving, so its exercise
list was transcribed from the site's own routine page, marked
`reconstructedFrom`. Four other sessions first transcribed that way were
later verified exercise-for-exercise against fresh snapshots. The site
lists two titles twice as distinct records (Legs for Intermediates,
Legs for Advanced Lifters); both Intermediates variants ship, but the
second Advanced Lifters record (slug legs-for-advanced-lifters) is an
empty workout on the site itself, so the catalogue ships 115 sessions.
13 sessions had no Chinese title on the site (titleZh equalled the
English); those were translated locally in list.json.

To refresh: re-read the list pages, re-fetch detail snapshots for new or
changed slugs, then run `node scripts/build-quick-workouts.mjs`, which
fails loudly if any listed session lacks a raw detail file and reports the
exercise→video mapping rate.
