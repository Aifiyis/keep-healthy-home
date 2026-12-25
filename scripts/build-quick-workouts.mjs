#!/usr/bin/env node
/**
 * Build the quick-workout catalogue from the vendored MuscleWiki sessions.
 *
 * Inputs (see data/musclewiki-routines/README.md for provenance):
 *   - data/musclewiki-routines/list.json   the 116 sessions in site order
 *     (English/Chinese titles, level, goal, description)
 *   - data/musclewiki-routines/raw/<slug>.json  per-session detail extracted
 *     from the public workout page (exercises, sets/reps, muscles, steps)
 *   - public/exercise-index/*.json         imported 1,576-exercise index,
 *     used to map each prescribed exercise to its demonstration video
 *   - src/lib/core-catalog.generated.ts + src/lib/exercise-catalog.ts
 *     core catalogue names, for catalogId mapping where names match
 *
 * Output: src/lib/quick-workouts.generated.ts (QUICK_WORKOUTS), imported
 * lazily by the Quick tab. Exercises that match neither library keep their
 * original name/sets/reps/steps (text fallback) and are counted in the
 * build report. Fails loudly if a listed session has no raw detail file.
 *
 * Usage: node scripts/build-quick-workouts.mjs
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nameZhOf } from './zh-name.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const routinesDir = path.join(root, 'data', 'musclewiki-routines');
const indexDir = path.join(root, 'public', 'exercise-index');
const outPath = path.join(root, 'src', 'lib', 'quick-workouts.generated.ts');

/** MuscleWiki category name -> this app's equipment id (single 自重 id). */
const CATEGORY_EQUIPMENT = {
  Bodyweight: 'bodyweight',
  Dumbbells: 'dumbbells',
  Barbell: 'barbell',
  Band: 'bands',
  Bands: 'bands',
  Kettlebells: 'kettlebell',
  Cables: 'cable',
  Cable: 'cable',
  Machine: 'machine',
  'Smith-Machine': 'smith-machine',
  'Smith Machine': 'smith-machine',
  Cardio: 'cardio',
  'Medicine-Ball': 'medicine-ball',
  'Medicine Ball': 'medicine-ball',
  Plate: 'plate',
  'Bosu-Ball': 'bosu-ball',
  'Bosu Ball': 'bosu-ball',
  TRX: 'trx',
  Stretches: 'stretches',
  Yoga: 'yoga',
  Recovery: 'recovery',
  Vitruvian: 'vitruvian',
};

/** MuscleWiki muscle name -> app Muscle id. Unmapped names are dropped
 *  from the muscle list and reported (never guessed into a wrong group). */
const MUSCLE_MAP = {
  Chest: 'chest',
  'Mid and Lower Chest': 'chest',
  'Upper Chest': 'chest',
  Shoulders: 'shoulders',
  'Rear Shoulders': 'shoulders',
  'Posterior Deltoid': 'shoulders',
  'Anterior Deltoid': 'shoulders',
  'Lateral Deltoid': 'shoulders',
  'Front Shoulders': 'shoulders',
  Biceps: 'biceps',
  Triceps: 'triceps',
  Forearms: 'forearms',
  'Wrist Extensors': 'forearms',
  'Wrist Flexors': 'forearms',
  Lats: 'back',
  'Lower back': 'back',
  'Upper back': 'back',
  'Mid back': 'back',
  Traps: 'traps',
  'Traps (mid-back)': 'traps',
  Abdominals: 'abdominals',
  'Lower Abdominals': 'abdominals',
  Obliques: 'obliques',
  Glutes: 'glutes',
  'Gluteus Medius': 'glutes',
  Quads: 'quadriceps',
  Quadriceps: 'quadriceps',
  Hamstrings: 'hamstrings',
  'Medial Hamstrings': 'hamstrings',
  'Lateral Hamstrings': 'hamstrings',
  Calves: 'calves',
  Gastrocnemius: 'calves',
  Soleus: 'calves',
  'Tibialis Anterior': 'calves',
  'Gluteus Maximus': 'glutes',
  'Long Head Tricep': 'triceps',
  'Lateral Head Triceps': 'triceps',
  'Medial Head Triceps': 'triceps',
  'Long Head Bicep': 'biceps',
  'Short Head Bicep': 'biceps',
  'Upper Abdominals': 'abdominals',
  'Upper Traps': 'traps',
  'Upper Pectoralis': 'chest',
  'Rectus Femoris': 'quadriceps',
};

const normalize = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\bups\b/g, 'up')
    .replace(/\bpresses\b/g, 'press');

async function loadImported() {
  const byName = new Map();
  for (const file of await readdir(indexDir)) {
    if (!file.endsWith('.json') || file === 'manifest.json') continue;
    const entries = JSON.parse(await readFile(path.join(indexDir, file), 'utf8'));
    for (const entry of entries) {
      const key = normalize(entry.name);
      if (!byName.has(key)) byName.set(key, entry);
    }
  }
  return byName;
}

async function loadCoreNames() {
  const byName = new Map();
  const generated = await readFile(path.join(root, 'src/lib/core-catalog.generated.ts'), 'utf8');
  for (const line of generated.split('\n')) {
    if (!line.startsWith('  {"id"')) continue;
    const entry = JSON.parse(line.trim().replace(/,$/, ''));
    byName.set(normalize(entry.name), entry.id);
  }
  const handwritten = await readFile(path.join(root, 'src/lib/exercise-catalog.ts'), 'utf8');
  for (const match of handwritten.matchAll(/id: '([^']+)',\s*\n\s*name: '([^']+)'/g)) {
    const key = normalize(match[2]);
    if (!byName.has(key)) byName.set(key, match[1]);
  }
  return byName;
}

function parseReps(count) {
  const text = String(count ?? '').trim();
  const range = text.match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (range) return [Number(range[1]), Number(range[2])];
  const single = text.match(/^(\d+)$/);
  if (single) return [Number(single[1]), Number(single[1])];
  return null;
}

const list = JSON.parse(await readFile(path.join(routinesDir, 'list.json'), 'utf8'));
const imported = await loadImported();
const coreNames = await loadCoreNames();

// The site lists two titles twice (Legs for Intermediates / Advanced
// Lifters) as distinct records with different slugs, so raw files are
// queued per normalized title and consumed one per list entry.
const rawByName = new Map();
for (const file of (await readdir(path.join(routinesDir, 'raw'))).sort()) {
  if (!file.endsWith('.json')) continue;
  const raw = JSON.parse(await readFile(path.join(routinesDir, 'raw', file), 'utf8'));
  const key = normalize(raw.name);
  if (!rawByName.has(key)) rawByName.set(key, []);
  rawByName.get(key).push(raw);
}

const needed = new Map();
for (const item of list)
  needed.set(normalize(item.titleEn), (needed.get(normalize(item.titleEn)) ?? 0) + 1);
const missing = list.filter(
  (item) =>
    (rawByName.get(normalize(item.titleEn))?.length ?? 0) < needed.get(normalize(item.titleEn)),
);
if (missing.length) {
  console.error(`Missing raw detail for ${missing.length} listed sessions:`);
  for (const item of missing) console.error(`  #${item.index} ${item.titleEn}`);
  process.exit(1);
}

let exerciseTotal = 0;
let videoMapped = 0;
let coreMapped = 0;
const unmappedNames = new Map();
const unmappedMuscles = new Set();

const skippedEmpty = [];
const workouts = list.flatMap((item) => {
  const raw = rawByName.get(normalize(item.titleEn)).shift();
  if (!raw.exercises?.length) {
    // One listed duplicate (legs-for-advanced-lifters) is an empty
    // workout on the site itself; shipping a card with no exercises
    // would break the start flow, so it is excluded and reported.
    skippedEmpty.push(raw.slug);
    return [];
  }
  const exercises = raw.exercises.map((entry) => {
    exerciseTotal += 1;
    const key = normalize(entry.name);
    const hit = imported.get(key);
    const catalogId = coreNames.get(key);
    if (hit?.videos?.front) videoMapped += 1;
    else unmappedNames.set(entry.name, (unmappedNames.get(entry.name) ?? 0) + 1);
    if (catalogId) coreMapped += 1;
    const muscles = [];
    for (const name of [...(entry.musclesPrimary ?? []), ...(entry.musclesSecondary ?? [])]) {
      const mapped = MUSCLE_MAP[name];
      if (!mapped) unmappedMuscles.add(name);
      else if (!muscles.includes(mapped)) muscles.push(mapped);
    }
    return {
      name: entry.name,
      nameZh: nameZhOf(entry.name),
      slug: entry.slug,
      category: entry.category ?? 'Bodyweight',
      equipmentId: CATEGORY_EQUIPMENT[entry.category] ?? 'bodyweight',
      sets: Math.min(6, Math.max(1, Number.parseInt(entry.sets, 10) || 3)),
      measure: entry.measure ?? 'reps',
      count: String(entry.count ?? ''),
      reps: parseReps(entry.count),
      muscles,
      steps: (entry.steps ?? []).slice(0, 8),
      ...(hit?.videos?.front
        ? {
            video: {
              front: hit.videos.front,
              ...(hit.videos.side ? { side: hit.videos.side } : {}),
            },
            importedId: hit.id,
          }
        : {}),
      ...(catalogId ? { catalogId } : {}),
    };
  });
  const equipmentIds = [...new Set(exercises.map((exercise) => exercise.equipmentId))];
  const muscles = [];
  for (const name of raw.musclesTargeted ?? []) {
    const mapped = MUSCLE_MAP[name];
    if (mapped && !muscles.includes(mapped)) muscles.push(mapped);
  }
  for (const exercise of exercises)
    for (const muscle of exercise.muscles) if (!muscles.includes(muscle)) muscles.push(muscle);
  const totalSets = exercises.reduce((sum, exercise) => sum + exercise.sets, 0);
  return [
    {
      slug: raw.slug,
      title: item.titleEn,
      titleZh: item.titleZh,
      level: item.levelEn,
      goal: item.goalEn,
      description: item.descriptionEn || raw.description || '',
      equipmentIds,
      muscles,
      minutes: Math.max(5, Math.round(totalSets * 2.2)),
      exercises,
    },
  ];
});

const header = `// Generated by scripts/build-quick-workouts.mjs — do not edit by hand.
// The ready-made MuscleWiki workout sessions (data/musclewiki-routines;
// 116 listed on the site, one empty duplicate excluded),
// in site list order. Exercise videos are hotlinked to media.musclewiki.com
// via the imported-library mapping; unmapped exercises keep name/sets/reps
// and English steps as a text fallback.

import type { QuickWorkout } from './quick-workouts';

export const QUICK_WORKOUTS: QuickWorkout[] = `;

await writeFile(outPath, header + JSON.stringify(workouts, null, 1) + ';\n');
console.log(
  `Quick workouts: ${workouts.length} sessions, ${exerciseTotal} exercise slots, ` +
    `video mapped ${videoMapped} (${((videoMapped / exerciseTotal) * 100).toFixed(1)}%), ` +
    `core mapped ${coreMapped}`,
);
if (skippedEmpty.length) console.log(`Skipped empty listed sessions: ${skippedEmpty.join(' | ')}`);
console.log(
  `Unmapped exercise names (${unmappedNames.size}): ${[...unmappedNames.keys()].join(' | ') || 'none'}`,
);
console.log(`Unmapped muscle names dropped: ${[...unmappedMuscles].join(', ') || 'none'}`);
