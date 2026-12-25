#!/usr/bin/env node
/**
 * Build the imported-exercise index from the raw MuscleWiki snapshot.
 *
 * Reads data/musclewiki-workout/<Category>.json (17 files, 1,576 exercises;
 * see that folder's README for provenance) and writes:
 *   - public/exercise-index/<category-slug>.json  one slim shard per category
 *   - public/exercise-index/manifest.json         category / count / file list
 *   - src/lib/core-videos.generated.ts            core-library video mapping
 *
 * Videos stay hotlinked to media.musclewiki.com; nothing is downloaded.
 * The female variant of a video URL replaces "/male-" with "/female-"
 * (present for roughly 85% of exercises; players fall back on error).
 *
 * Usage: node scripts/build-exercise-index.mjs
 */
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data', 'musclewiki-workout');
const indexDir = path.join(root, 'public', 'exercise-index');
const coreVideosPath = path.join(root, 'src', 'lib', 'core-videos.generated.ts');

/** Category file basenames, in display order. Keep in sync with CATEGORIES
 *  in src/lib/imported-exercises.ts. */
const CATEGORIES = [
  'Bodyweight',
  'Dumbbells',
  'Barbell',
  'Band',
  'Kettlebells',
  'Cables',
  'Machine',
  'Smith-Machine',
  'Cardio',
  'Medicine-Ball',
  'Plate',
  'Bosu-Ball',
  'TRX',
  'Stretches',
  'Yoga',
  'Recovery',
  'Vitruvian',
];

/** MuscleWiki targetMuscles -> this app's muscle ids (src/lib/muscles.ts).
 *  Anything not listed here and not already an app muscle id is dropped. */
const MUSCLE_MAP = {
  quads: 'quadriceps',
  lats: 'back',
  'front-shoulders': 'shoulders',
  'rear-shoulders': 'shoulders',
  'traps-middle': 'traps',
};
const APP_MUSCLES = new Set([
  'chest',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'back',
  'traps',
  'abdominals',
  'obliques',
  'glutes',
  'quadriceps',
  'hamstrings',
  'calves',
]);

/**
 * Core library (src/lib/exercise-catalog.ts, 54 exercises) -> imported
 * exercise, matched by hand only where both the movement name and the
 * equipment agree. Deliberately unmapped (no equivalent, or only a
 * different-equipment lookalike): squat (sit-to-stand), heel (heel slide),
 * pushup (wall push-up), march, wc-bench-hops, heel-dig-bridge,
 * suitcase-carry (no single-dumbbell version), band-glute-bridge-abduction,
 * marching-glute-bridge.
 */
const CORE_VIDEO_MAP = {
  press: { category: 'Dumbbells', name: 'Dumbbell Bench Press' },
  row: { category: 'Dumbbells', name: 'Dumbbell Row Bilateral' },
  bridge: { category: 'Bodyweight', name: 'Glute Bridge' },
  calf: { category: 'Bodyweight', name: 'Calf Raises' },
  split: { category: 'Bodyweight', name: 'Split Squat' },
  bird: { category: 'Bodyweight', name: 'Bird Dog' },
  curl: { category: 'Dumbbells', name: 'Dumbbell Curl' },
  'wc-barbell-reverse-lunge': { category: 'Barbell', name: 'Barbell Reverse Lunge' },
  'wc-cable-face-pull': { category: 'Cables', name: 'Cable Rope Face Pulls' },
  'bodyweight-squat': { category: 'Bodyweight', name: 'Bodyweight Squat' },
  // Prone, arms overhead then elbows bent into a W: same pattern as prone-w.
  'prone-w': { category: 'Recovery', name: 'I Into W' },
  'dumbbell-wrist-extension': { category: 'Dumbbells', name: 'Dumbbell Wrist Extension' },
  'goblet-squat': { category: 'Dumbbells', name: 'Dumbbell Goblet Squat' },
  'dumbbell-romanian-deadlift': { category: 'Dumbbells', name: 'Dumbbell Romanian Deadlift' },
  'dumbbell-floor-press': { category: 'Dumbbells', name: 'Dumbbell Floor Press' },
  'dumbbell-overhead-press': { category: 'Dumbbells', name: 'Dumbbell Overhead Press' },
  'dumbbell-lateral-raise': { category: 'Dumbbells', name: 'Dumbbell Lateral Raise' },
  'hammer-curl': { category: 'Dumbbells', name: 'Dumbbell Hammer Curl' },
  'overhead-triceps-extension': {
    category: 'Dumbbells',
    name: 'Dumbbell Overhead Tricep Extension',
  },
  'one-arm-dumbbell-row': { category: 'Dumbbells', name: 'Dumbbell Single Arm Row' },
  'dumbbell-step-up': { category: 'Dumbbells', name: 'Dumbbell Step Up' },
  'band-row': { category: 'Band', name: 'Band Row' },
  'band-face-pull': { category: 'Band', name: 'Band Face Pull' },
  'band-overhead-press': { category: 'Band', name: 'Band Overhead Press' },
  'band-chest-press': { category: 'Band', name: 'Band Chest Press' },
  'band-pull-apart': { category: 'Band', name: 'Band Pull Apart' },
  'kettlebell-deadlift': { category: 'Kettlebells', name: 'Kettlebell Deadlift (Single)' },
  'kettlebell-swing': { category: 'Kettlebells', name: 'Kettlebell Swing' },
  'kettlebell-goblet-squat': { category: 'Kettlebells', name: 'Kettlebell Goblet Squat' },
  'dead-hang': { category: 'Bodyweight', name: 'Dead Hang' },
  'assisted-pull-up': { category: 'Bodyweight', name: 'Bodyweight Assisted Pull Up' },
  'cardio-machine-intervals': { category: 'Cardio', name: 'Stationary Bike' },
  'steady-cardio-machine': { category: 'Cardio', name: 'Stationary Bike' },
  'dead-bug': { category: 'Bodyweight', name: 'Dead Bug' },
  'forearm-plank': { category: 'Bodyweight', name: 'Forearm Plank' },
  'side-plank': { category: 'Bodyweight', name: 'Elbow Side Plank' },
  'reverse-lunge': { category: 'Bodyweight', name: 'Bodyweight Reverse Lunge' },
  'wall-sit': { category: 'Bodyweight', name: 'Wall Sit' },
  superman: { category: 'Bodyweight', name: 'Supermans' },
  'single-leg-calf-raise': { category: 'Bodyweight', name: 'Bodyweight Single Leg Calf Raise' },
  'incline-push-up': { category: 'Bodyweight', name: 'Incline Push Up' },
  'barbell-romanian-deadlift': { category: 'Barbell', name: 'Barbell Romanian Deadlift' },
  'barbell-floor-press': { category: 'Barbell', name: 'Barbell Floor Press' },
  // No seated cable row in Cables; the standing row matches our sit-or-stand cue.
  'cable-row': { category: 'Cables', name: 'Cable Row Bar Standing Row' },
  'cable-triceps-pushdown': { category: 'Cables', name: 'Cable Rope Pushdown' },
};

const slugify = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'exercise';

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '');

function mapMuscles(targetMuscles) {
  const muscles = [];
  for (const raw of Array.isArray(targetMuscles) ? targetMuscles : []) {
    const mapped = MUSCLE_MAP[raw] ?? raw;
    if (APP_MUSCLES.has(mapped) && !muscles.includes(mapped)) muscles.push(mapped);
  }
  return muscles;
}

/** Split video URLs into front/side by the -front/-side filename suffix
 *  (some carry a _hash after it); unrecognised URLs fill the empty slots
 *  in order, front first. */
function splitVideos(urls) {
  const videos = { front: null, side: null };
  const unplaced = [];
  for (const url of Array.isArray(urls) ? urls : []) {
    if (typeof url !== 'string' || !url) continue;
    const match = url.match(/-(front|side)(?:_[^/]*)?\.mp4$/i);
    const slot = match?.[1].toLowerCase();
    if (slot && !videos[slot]) videos[slot] = url;
    else unplaced.push(url);
  }
  for (const url of unplaced) {
    if (!videos.front) videos.front = url;
    else if (!videos.side) videos.side = url;
  }
  return videos;
}

/** Instructions arrive numbered with the digit glued to the text
 *  ("1Attach band...", "290° angles..." = step 2, "90° angles...").
 *  Strip a leading number only when it matches the step position, so a
 *  genuine leading quantity survives. */
function cleanInstructions(instructions) {
  const cleaned = [];
  const list = Array.isArray(instructions) ? instructions : [];
  list.forEach((raw, index) => {
    if (typeof raw !== 'string') return;
    let text = raw.trim();
    const step = String(index + 1);
    if (text.startsWith(step)) {
      const rest = text.slice(step.length);
      if (/^[.)]\s/.test(rest) || /^[^\s\d]/.test(rest) || /^\d+°/.test(rest))
        text = rest.replace(/^[.)]\s*/, '');
    }
    text = text.replace(/\s+/g, ' ').trim().slice(0, 300);
    if (text) cleaned.push(text);
  });
  return cleaned.slice(0, 8);
}

function toImportedExercise(raw, category, categorySlug, usedIds) {
  const name = cleanText(raw.exerciseName) || 'Unnamed exercise';
  const baseId = `${categorySlug}-${slugify(name)}`;
  let id = baseId;
  for (let suffix = 2; usedIds.has(id); suffix++) id = `${baseId}-${suffix}`;
  usedIds.add(id);
  const details = raw.moreDetails ?? {};
  return {
    id,
    name,
    category,
    equipment: cleanText(raw.equipmentNeeded) || category,
    muscles: mapMuscles(raw.targetMuscles),
    difficulty: cleanText(details.Difficulty) || null,
    force: cleanText(details.Force) || null,
    mechanic: cleanText(details.Mechanic) || null,
    videos: splitVideos(raw.exerciseVideos),
    instructions: cleanInstructions(raw.exerciseInstructions),
  };
}

const quote = (value) =>
  value === null ? 'null' : `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Object keys as Prettier would print them: bare when a valid identifier. */
const quoteKey = (key) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : quote(key));

function renderCoreVideos(entries) {
  // Match Prettier (printWidth 100) so regenerating stays format-clean:
  // an over-long assignment breaks after the colon, except for the last
  // property in the object, which Prettier leaves on one line.
  const prop = (key, value, isLast = false) => {
    const line = `    ${key}: ${quote(value)},`;
    return isLast || line.length <= 100 ? line : `    ${key}:\n      ${quote(value)},`;
  };
  const body = entries
    .map(
      ([coreId, video]) =>
        `  ${quoteKey(coreId)}: {\n` +
        `${prop('name', video.name)}\n` +
        `${prop('category', video.category)}\n` +
        `${prop('front', video.front)}\n` +
        `${prop('side', video.side, true)}\n` +
        '  },',
    )
    .join('\n');
  return `// Generated by scripts/build-exercise-index.mjs — do not edit by hand.
// Core-library exercises matched to MuscleWiki demonstration videos by name
// and equipment. Source data: data/musclewiki-workout (2026-12-26 snapshot).
// Videos are hotlinked; the female variant replaces "/male-" with "/female-".

export type CoreVideo = {
  name: string;
  category: string;
  front: string | null;
  side: string | null;
};

export const CORE_VIDEOS: Record<string, CoreVideo> = {
${body}
};
`;
}

async function main() {
  const files = (await readdir(dataDir)).filter((file) => file.endsWith('.json'));
  const expected = CATEGORIES.map((category) => `${category}.json`);
  const missing = expected.filter((file) => !files.includes(file));
  const unexpected = files.filter((file) => !expected.includes(file));
  if (missing.length || unexpected.length)
    throw new Error(
      `data/musclewiki-workout mismatch. Missing: ${missing.join(', ') || 'none'}; ` +
        `unexpected: ${unexpected.join(', ') || 'none'}. Update CATEGORIES in this script ` +
        'and in src/lib/imported-exercises.ts together.',
    );

  await mkdir(indexDir, { recursive: true });
  for (const stale of await readdir(indexDir))
    if (stale.endsWith('.json')) await unlink(path.join(indexDir, stale));

  const usedIds = new Set();
  const byCategoryName = new Map();
  const manifestCategories = [];
  let total = 0;
  let totalBytes = 0;

  for (const category of CATEGORIES) {
    const slug = slugify(category);
    const rawList = JSON.parse(await readFile(path.join(dataDir, `${category}.json`), 'utf8'));
    if (!Array.isArray(rawList)) throw new Error(`${category}.json is not a JSON array`);
    const exercises = rawList.map((raw) => toImportedExercise(raw, category, slug, usedIds));
    byCategoryName.set(category, exercises);
    const file = `${slug}.json`;
    const json = `${JSON.stringify(exercises)}\n`;
    await writeFile(path.join(indexDir, file), json);
    const bytes = Buffer.byteLength(json);
    total += exercises.length;
    totalBytes += bytes;
    manifestCategories.push({ slug, name: category, count: exercises.length, file });
    console.log(`${file.padEnd(22)} ${String(exercises.length).padStart(4)} exercises  ${bytes} B`);
  }

  const manifest = { total, categories: manifestCategories };
  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
  await writeFile(path.join(indexDir, 'manifest.json'), manifestJson);
  totalBytes += Buffer.byteLength(manifestJson);
  console.log(
    `${'manifest.json'.padEnd(22)} ${String(total).padStart(4)} exercises  ` +
      `${Buffer.byteLength(manifestJson)} B`,
  );
  console.log(`Total index size: ${totalBytes} B (${(totalBytes / 1024).toFixed(1)} KiB)`);

  const failures = [];
  const coreEntries = [];
  for (const [coreId, target] of Object.entries(CORE_VIDEO_MAP)) {
    const exercise = byCategoryName.get(target.category)?.find((e) => e.name === target.name);
    if (!exercise) {
      failures.push(`${coreId} -> ${target.category}/${target.name} (not found)`);
      continue;
    }
    if (!exercise.videos.front && !exercise.videos.side) {
      failures.push(`${coreId} -> ${target.category}/${target.name} (no videos)`);
      continue;
    }
    coreEntries.push([
      coreId,
      {
        name: exercise.name,
        category: exercise.category,
        front: exercise.videos.front,
        side: exercise.videos.side,
      },
    ]);
  }
  if (failures.length)
    throw new Error(`Core video mapping targets missing:\n  ${failures.join('\n  ')}`);
  await writeFile(coreVideosPath, renderCoreVideos(coreEntries));
  console.log(`Core videos mapped: ${coreEntries.length} -> src/lib/core-videos.generated.ts`);
}

await main();
