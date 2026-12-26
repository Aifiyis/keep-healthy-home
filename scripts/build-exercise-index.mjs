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
import { nameZhOf } from './zh-name.mjs';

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
 * pushup (wall push-up), wc-bench-hops, heel-dig-bridge,
 * suitcase-carry (no single-dumbbell version), band-glute-bridge-abduction,
 * marching-glute-bridge. Marching in place and the supported calf raise
 * were removed from the core library on 2026-12-26 and stay unmapped.
 */
const CORE_VIDEO_MAP = {
  press: { category: 'Dumbbells', name: 'Dumbbell Bench Press' },
  // Chest-supported incline-bench row; the unsupported bilateral row is
  // its own core exercise (dumbbell-bent-over-row) below.
  row: { category: 'Dumbbells', name: 'Dumbbell Laying Incline Row' },
  'dumbbell-bent-over-row': { category: 'Dumbbells', name: 'Dumbbell Row Bilateral' },
  bridge: { category: 'Bodyweight', name: 'Glute Bridge' },
  split: { category: 'Bodyweight', name: 'Split Squat' },
  bird: { category: 'Bodyweight', name: 'Bird Dog' },
  curl: { category: 'Dumbbells', name: 'Dumbbell Curl' },
  'wc-barbell-reverse-lunge': { category: 'Barbell', name: 'Barbell Reverse Lunge' },
  'wc-cable-face-pull': { category: 'Cables', name: 'Cable Rope Face Pulls' },
  'bodyweight-squat': { category: 'Bodyweight', name: 'Bodyweight Squat' },
  // Prone, arms overhead in a Y then elbows bent into a W. The plain
  // prone W raise uses an external clip (CORE_EXTERNAL_VIDEOS below).
  'prone-yw': { category: 'Recovery', name: 'I Into W' },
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

/**
 * Core exercises with no MuscleWiki equivalent, hotlinked from elsewhere.
 * prone-w: 7-second demonstration clip from Rep & Range's exercise atlas
 * (https://repandrange.com/workouts/exercise-atlas/prone-w), single
 * camera angle, so side stays null and the player shows one view.
 */
const CORE_EXTERNAL_VIDEOS = {
  'prone-w': {
    name: 'Prone W (Rep & Range)',
    category: 'External',
    front: 'https://repandrange.com/video/movement/prone-w.mp4',
    side: null,
  },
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
// Exception: prone-w is hotlinked from repandrange.com (single angle).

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

/* ------------------------------------------------------------------ */
/* Core catalogue promotion                                            */
/*                                                                     */
/* The hand-written core library has 54 exercises. That is a base,     */
/* not a library: one or two movements per equipment type makes plans  */
/* repeat. This section promotes a curated slice of the imported       */
/* MuscleWiki data into the core catalogue (src/lib/                   */
/* core-catalog.generated.ts) with the parameters the planner needs    */
/* inferred deterministically: muscles, equipment requirements,       */
/* injury avoid-list, rep range, side/weighted flags, difficulty and  */
/* movement pattern, a Chinese name from a term dictionary, and        */
/* template cue/steps (finite strings, translated in zh-CN locale;    */
/* the original English instructions stay available for detail view).  */
/*                                                                     */
/* Selection is quality-first: home-friendly categories only (no gym   */
/* machines / Smith / Vitruvian, no yoga/recovery/stretching in the    */
/* strength planner), Novice/Beginner/Intermediate only, exotic or     */
/* high-skill movements excluded, duplicates of the existing 54        */
/* removed, per-category quotas with pattern/muscle diversity.         */
/* ------------------------------------------------------------------ */

const PROMOTE_QUOTAS = {
  Bodyweight: 26,
  Dumbbells: 30,
  Band: 14,
  Kettlebells: 14,
  Barbell: 14,
  Plate: 8,
  Cables: 14,
  TRX: 10,
  'Medicine-Ball': 8,
  'Bosu-Ball': 6,
  Cardio: 6,
};

const CATEGORY_EQUIPMENT = {
  Bodyweight: null,
  Dumbbells: 'dumbbells',
  Band: 'bands',
  Kettlebells: 'kettlebell',
  Barbell: 'barbell',
  Plate: 'plate',
  Cables: 'cable',
  TRX: 'trx',
  'Medicine-Ball': 'medicine-ball',
  'Bosu-Ball': 'bosu-ball',
  Cardio: 'cardio',
};

const CATEGORY_EQUIPMENT_LABEL = {
  Bodyweight: 'None',
  Dumbbells: 'Dumbbells',
  Band: 'Resistance band',
  Kettlebells: 'Kettlebell',
  Barbell: 'Barbell and plates',
  Plate: 'Weight plate',
  Cables: 'Cable machine',
  TRX: 'TRX / suspension trainer',
  'Medicine-Ball': 'Medicine ball',
  'Bosu-Ball': 'Bosu ball',
  Cardio: 'Cardio machine',
};

/** High-skill, high-impact, partner, or equipment-we-do-not-model moves. */
const PROMOTE_EXCLUDE =
  /\b(jump|jumping|hop|hops|plyo|burpee|sprint|snatch|clean and|power clean|hang clean|jerk|muscle up|handstand|planche|front lever|back lever|human flag|dragon flag|pistol|nordic|sissy|kip|kipping|ring|rings|landmine|ez bar|e-z|partner|toss|throw|slam|battle rope|box jump|depth|tuck jump|star jump|skater|mountain climber|bear crawl|crab|turkish|windmill|jefferson|zercher|hack squat|overhead squat|behind the neck|behind neck|upright row|good morning|bayesian|zottman|gironda|meadows|spider|drag curl|concentration|preacher|deficit|paused|tempo|eccentric|partial|21s|around the world|halo|wood ?chop|rainbow|scorpion|superman push|clap|explosive|plyometric|single leg deadlift|pistol squat|shrimp|cossack|curtsy|kickstand|b-stance|staggered|offset|bottoms up|waiter|renegade|man maker|devil|thruster|wall ball|box step|step over|lateral bound|broad|vertical|tuck|v-up|v up|toe touch|windshield|flutter|scissor|bicycle|supine toe|hollow rock|arch rock|skin the cat|german hang|dead hang|assisted pull|assisted chin|stability ball|swiss ball|pop squat|plank jack|press jack|jacks|jack|tibialis|donkey|lawnmower|silverback|headlock|decline|high bar|low bar|belt|hold row|hold curl|hold press|to pullover|to chest press|l sit|bradford|walkover|pike|slider)\b/i;

/** Movement pattern from the name; order matters (specific first). */
function patternOf(name, category) {
  const n = name.toLowerCase();
  if (category === 'Cardio') return 'cardio';
  if (/\b(wrist|forearm|pinch grip)\b/.test(n)) return 'forearm';
  if (/\b(hamstring curl|leg curl)\b/.test(n)) return 'knee-flexion';
  if (/\b(calf|calve|heel raise|toe raise)\b/.test(n)) return 'calf';
  if (/\b(carry|farmer|farmers|suitcase|march in place)\b/.test(n)) return 'carry';
  if (/\b(plank|wall sit|hollow hold|dead hang|hang|hold)\b/.test(n)) return 'hold';
  if (
    /\b(deadlift|romanian|rdl|hinge|swing|good morning|pull through|hip thrust|glute bridge|bridge)\b/.test(
      n,
    )
  )
    return 'hinge';
  if (/\b(lunge|split squat|step up|step-up|bulgarian)\b/.test(n)) return 'lunge';
  if (/\b(squat|sit to stand|leg press)\b/.test(n)) return 'squat';
  if (/\b(pull ?up|chin ?up|pulldown|pull down|lat pull|straight arm pull)\b/.test(n))
    return 'pull-vertical';
  if (/\b(row|face pull|pull apart|rear delt|reverse fly|reverse flye)\b/.test(n))
    return 'pull-horizontal';
  if (
    /\b(overhead press|shoulder press|military press|push press|arnold|press)\b/.test(n) &&
    /\b(overhead|shoulder|military|arnold)\b/.test(n)
  )
    return 'push-vertical';
  if (
    /\b(bench press|floor press|chest press|push ?up|pushup|dip|fly|flye|crossover|press)\b/.test(n)
  )
    return 'push-horizontal';
  if (/\b(curl)\b/.test(n)) return 'curl';
  if (/\b(glute kickback|leg kickback|hip kickback|straight leg kickback)\b/.test(n)) return 'core';
  if (
    /\b(tricep|triceps|pushdown|skull|extension)\b/.test(n) &&
    !/\b(leg extension|back extension|hip extension)\b/.test(n)
  )
    return 'triceps';
  if (
    /\b(lateral raise|front raise|raise|shrug|upright)\b/.test(n) &&
    !/\b(calf|calve|leg raise|knee raise|hip raise)\b/.test(n)
  )
    return 'shoulder-raise';
  if (/\b(calf|calve|heel raise|toe raise)\b/.test(n)) return 'calf';
  if (
    /\b(crunch|sit ?up|situp|leg raise|knee raise|dead bug|bird dog|russian twist|twist|oblique|ab |abs|core|rollout|mountain|hollow|superman|back extension|hyperextension|glute kickback|kickback|abduction|fire hydrant|clamshell)\b/.test(
      n,
    )
  )
    return 'core';
  if (/\b(wrist|forearm|pinch grip)\b/.test(n)) return 'forearm';
  if (/\b(bike|row erg|rower|ski erg|treadmill|elliptical|stair|cardio|jog|run|walk)\b/.test(n))
    return 'cardio';
  return 'other';
}

const PATTERN_GROUP = {
  carry: 'Core control',
  hold: 'Core control',
  hinge: 'Posterior chain',
  lunge: 'Legs & balance',
  squat: 'Legs',
  'pull-vertical': 'Back & arms',
  'pull-horizontal': 'Back & arms',
  'push-vertical': 'Shoulders & upper back',
  'push-horizontal': 'Chest & arms',
  curl: 'Arms',
  triceps: 'Arms',
  'shoulder-raise': 'Shoulders & upper back',
  calf: 'Lower legs',
  core: 'Core control',
  forearm: 'Forearms',
  'knee-flexion': 'Posterior chain',
  cardio: 'Warm-up & cardio',
  other: 'Full body',
};

const PATTERN_MUSCLES = {
  carry: ['forearms', 'obliques', 'traps'],
  hold: ['abdominals', 'obliques'],
  hinge: ['glutes', 'hamstrings'],
  lunge: ['quadriceps', 'glutes'],
  squat: ['quadriceps', 'glutes'],
  'pull-vertical': ['back', 'biceps'],
  'pull-horizontal': ['back', 'biceps'],
  'push-vertical': ['shoulders', 'triceps'],
  'push-horizontal': ['chest', 'triceps'],
  curl: ['biceps'],
  triceps: ['triceps'],
  'shoulder-raise': ['shoulders'],
  calf: ['calves'],
  core: ['abdominals'],
  forearm: ['forearms'],
  'knee-flexion': ['hamstrings'],
  cardio: ['quadriceps', 'calves'],
  other: [],
};

/** Finite cue/steps/avoid templates per pattern. Every string here must
 *  have a zh-CN entry (tests/i18n-coverage.test.ts enforces it). The
 *  exercise-specific English instructions are kept separately. */
const PATTERN_TEXT = {
  squat: {
    cue: 'Sit between your hips. Keep your whole foot down.',
    steps: [
      'Set your feet in a comfortable stance and brace your trunk.',
      'Bend your hips and knees to a comfortable depth, keeping your chest tall.',
      'Push the floor away to stand, then repeat slowly.',
    ],
    avoid: 'Avoid letting your heels lift or your knees collapse inward.',
  },
  hinge: {
    cue: 'Push your hips back. Keep the load close.',
    steps: [
      'Stand tall and brace your trunk with a flat back.',
      'Soften your knees and hinge your hips back until you feel your hamstrings load.',
      'Squeeze your glutes to stand tall, then hinge to repeat.',
    ],
    avoid: 'Avoid rounding your back or turning the hinge into a squat.',
  },
  lunge: {
    cue: 'Step with control. Keep your front foot planted.',
    steps: [
      'Set a stable stance near a support if you want balance help.',
      'Bend both knees a little, keeping your trunk tall.',
      'Press through the front foot to return, then switch sides.',
    ],
    avoid: 'Avoid a narrow stance, forcing depth, or pushing through knee pain.',
  },
  'push-horizontal': {
    cue: 'Press smoothly. Keep your trunk steady.',
    steps: [
      'Set your hands or the load in a comfortable pressing position.',
      'Lower slowly to a comfortable depth with elbows slightly tucked.',
      'Press away without shrugging, then repeat.',
    ],
    avoid: 'Avoid flaring your elbows wide or dropping the load.',
  },
  'push-vertical': {
    cue: 'Brace your trunk. Press without leaning back.',
    steps: [
      'Hold the load at shoulder height, seated or standing tall.',
      'Brace your abdomen and press overhead to a comfortable height.',
      'Lower slowly back to shoulder height.',
    ],
    avoid: 'Avoid arching your back or pressing through shoulder pain.',
  },
  'pull-horizontal': {
    cue: 'Chest tall. Pull your elbows back.',
    steps: [
      'Set up with a tall trunk and the load in front of you.',
      'Pull your elbows back and squeeze your shoulder blades.',
      'Return slowly until your arms are straightish, then repeat.',
    ],
    avoid: 'Avoid shrugging, twisting, or using momentum.',
  },
  'pull-vertical': {
    cue: 'Pull your elbows down. Keep your ribs quiet.',
    steps: [
      'Grip securely and set your shoulders down away from your ears.',
      'Pull your elbows down towards your ribs as far as you can control.',
      'Return slowly to straight arms without swinging.',
    ],
    avoid: 'Avoid kicking, swinging, or forcing the top position.',
  },
  curl: {
    cue: 'Elbows stay close. Curl without rocking.',
    steps: [
      'Stand or sit tall holding the load with a comfortable grip.',
      'Curl the load towards your shoulders, keeping elbows by your sides.',
      'Lower slowly to straight arms, then repeat.',
    ],
    avoid: 'Avoid rocking your trunk or swinging the weight up.',
  },
  triceps: {
    cue: 'Upper arms stay still. Move only at the elbows.',
    steps: [
      'Set your upper arms in a fixed, comfortable position.',
      'Straighten your elbows against the resistance.',
      'Bend your elbows slowly to return, then repeat.',
    ],
    avoid: 'Avoid flaring your elbows or forcing the shoulder range.',
  },
  'shoulder-raise': {
    cue: 'Lead with your elbows. Stop below shoulder height.',
    steps: [
      'Stand tall holding a light load by your sides.',
      'Raise your arms with slightly bent elbows to a comfortable height.',
      'Lower slowly without swinging.',
    ],
    avoid: 'Avoid shrugging or using momentum.',
  },
  calf: {
    cue: 'Rise, pause, lower slowly.',
    steps: [
      'Stand tall, holding a support if you want balance help.',
      'Rise onto the balls of your feet and pause briefly.',
      'Lower your heels slowly to the floor.',
    ],
    avoid: 'Avoid bouncing or rolling onto the outer edges of your feet.',
  },
  core: {
    cue: 'Move slowly. Keep your pelvis quiet.',
    steps: [
      'Set up in the start position and breathe out gently.',
      'Move through a small, controlled range while your trunk stays steady.',
      'Return slowly to the start, then repeat.',
    ],
    avoid: 'Avoid holding your breath, arching your back, or rushing.',
  },
  hold: {
    cue: 'Make one long line. Breathe steadily.',
    steps: [
      'Set up in the hold position with a comfortable, supported variation.',
      'Hold for the target seconds while breathing steadily.',
      'Come out of the position slowly before your form breaks.',
    ],
    avoid: 'Avoid holding your breath or continuing with joint pain.',
  },
  carry: {
    cue: 'Walk tall. Do not lean away from the weight.',
    steps: [
      'Pick the weight up with a flat back and stand tall.',
      'Walk slowly for the target seconds, keeping your ribs stacked over your pelvis.',
      'Set the weight down under control and switch sides if needed.',
    ],
    avoid: 'Avoid rushing, leaning sideways, or gripping through pain.',
  },
  forearm: {
    cue: 'Keep your forearm still. Use a very light weight.',
    steps: [
      'Support your forearm so only your wrist can move.',
      'Move your hand through a comfortable range against the resistance.',
      'Return slowly, then repeat.',
    ],
    avoid: 'Avoid moving the elbow or forcing the wrist range.',
  },
  'knee-flexion': {
    cue: 'Bend your knee slowly. Keep your hips still.',
    steps: [
      'Set up with your hips supported and the resistance behind your lower leg.',
      'Bend your knee to pull your heel towards you through a comfortable range.',
      'Straighten your knee slowly, then repeat.',
    ],
    avoid: 'Avoid arching your back or swinging your leg.',
  },
  cardio: {
    cue: 'Keep a pace you can sustain. Breathe steadily.',
    steps: [
      'Warm up easily for several minutes.',
      'Work at a brisk but controlled effort for the target rounds or minutes.',
      'Cool down easily and stop if you feel dizzy or chest discomfort.',
    ],
    avoid: 'Avoid sprinting or pushing through joint pain.',
  },
  other: {
    cue: 'Move slowly through a comfortable range.',
    steps: [
      'Set up in the start position shown in the video.',
      'Move slowly through a comfortable range, keeping your trunk steady.',
      'Return to the start under control, then repeat.',
    ],
    avoid: 'Stop if you feel sharp or increasing pain. Use a load you can control.',
  },
};

function inferMuscles(name, mapped, pattern) {
  const muscles = [...mapped];
  const add = (muscle) => {
    if (!muscles.includes(muscle)) muscles.push(muscle);
  };
  const n = name.toLowerCase();
  if (/\bcalf|heel raise/.test(n)) add('calves');
  if (/\bglute|hip thrust|glute kickback|leg kickback|abduction|fire hydrant|clamshell/.test(n))
    add('glutes');
  if (/\bhamstring|leg curl|nordic/.test(n)) add('hamstrings');
  if (/\bquad|squat|lunge|step up|leg extension/.test(n)) add('quadriceps');
  if (/\bchest|pec|bench press|floor press|push ?up|fly|crossover/.test(n)) add('chest');
  if (/\blat|pulldown|pull ?up|chin ?up|\brow\b/.test(n)) add('back');
  if (/\bbicep|\bcurl\b/.test(n) && !/hamstring curl|leg curl|wrist curl/.test(n)) add('biceps');
  if (/\bsuperman|back extension|hyperextension/.test(n)) {
    add('back');
    add('glutes');
  }
  if (/\btricep|pushdown|skull|dip\b/.test(n)) add('triceps');
  if (/\bshoulder|delt|overhead press|lateral raise|front raise|face pull/.test(n))
    add('shoulders');
  if (/\bshrug|trap/.test(n)) add('traps');
  if (/\bwrist|forearm|grip|pinch|farmer|carry/.test(n)) add('forearms');
  if (/\boblique|side plank|side bend|russian twist|wood/.test(n)) add('obliques');
  if (/\bcrunch|sit ?up|dead bug|plank|hollow|leg raise|knee raise|\bab\b/.test(n))
    add('abdominals');
  if (!muscles.length) for (const muscle of PATTERN_MUSCLES[pattern] ?? []) add(muscle);
  return muscles.slice(0, 4);
}

/** Conservative injury avoid-list from pattern and name keywords. */
function avoidForOf(name, pattern) {
  const n = name.toLowerCase();
  const avoid = new Set();
  const add = (...areas) => areas.forEach((area) => avoid.add(area));
  if (pattern === 'squat' || pattern === 'lunge') add('Knee', 'Hip', 'Ankle / foot');
  if (pattern === 'hinge') add('Lower back', 'Hip');
  if (pattern === 'push-vertical' || pattern === 'shoulder-raise')
    add('Shoulder', 'Upper back / neck', 'Elbow');
  if (pattern === 'push-horizontal') add('Shoulder', 'Elbow', 'Wrist / hand');
  if (pattern === 'pull-vertical') add('Shoulder', 'Elbow', 'Wrist / hand');
  if (pattern === 'pull-horizontal') add('Shoulder', 'Elbow');
  if (pattern === 'curl') add('Elbow', 'Wrist / hand');
  if (pattern === 'triceps') add('Elbow', 'Shoulder');
  if (pattern === 'calf') add('Ankle / foot');
  if (pattern === 'core' || pattern === 'hold') add('Lower back');
  if (pattern === 'carry') add('Shoulder', 'Elbow', 'Wrist / hand', 'Lower back');
  if (pattern === 'forearm') add('Wrist / hand', 'Elbow');
  if (pattern === 'knee-flexion') add('Knee', 'Hip');
  if (pattern === 'cardio') add('Knee', 'Hip', 'Ankle / foot');
  if (/\bbench|incline|decline|lying|supine|prone\b/.test(n) && pattern.startsWith('push'))
    add('Shoulder');
  if (/\bbent over|bent-over|pendlay|stiff leg|straight leg/.test(n)) add('Lower back');
  if (/\bsingle leg|one leg|balance|bosu\b/.test(n)) add('Ankle / foot', 'Knee');
  if (/\bjump|hop|plyo|swing\b/.test(n)) add('Lower back', 'Knee', 'Ankle / foot');
  if (/\boverhead\b/.test(n)) add('Shoulder', 'Upper back / neck');
  if (/\bplank|push ?up|pushup|dip\b/.test(n)) add('Wrist / hand', 'Shoulder');
  if (/\bcrunch|sit ?up|leg raise|twist\b/.test(n)) add('Lower back', 'Hip');
  return [...avoid];
}

/** Equipment requirement groups: each group must be satisfied by any one
 *  owned item. Category kit first, then furniture inferred from the name. */
function requiresOf(category, name) {
  const n = name.toLowerCase();
  const groups = [];
  const kit = CATEGORY_EQUIPMENT[category];
  if (kit) groups.push([kit]);
  if (
    /\bpull ?up|chin ?up|pullup|inverted|hanging|toes to bar|hang\b/.test(n) &&
    category === 'Bodyweight'
  )
    groups.push(['pullup-bar']);
  if (/\bwall\b/.test(n)) groups.push(['wall']);
  else if (/\bincline bench|incline press|incline fly|incline curl|incline row/.test(n))
    groups.push(['incline-bench', 'bench']);
  else if (/\bbench press|bench\b|chest supported|seal row/.test(n))
    groups.push(['bench', 'incline-bench']);
  else if (/\bchair dip|chair\b/.test(n)) groups.push(['chair', 'bench', 'support']);
  else if (
    /\bseated\b/.test(n) &&
    ['Bodyweight', 'Dumbbells', 'Band', 'Kettlebells', 'Plate'].includes(category)
  )
    groups.push(['chair', 'bench', 'incline-bench']);
  else if (/\bstep up|step-up|box\b/.test(n) && category !== 'Cardio')
    groups.push(['bench', 'incline-bench', 'chair', 'support']);
  else if (/\bdip\b/.test(n) && category === 'Bodyweight')
    groups.push(['support', 'chair', 'bench']);
  else if (/\bbulgarian\b/.test(n)) groups.push(['bench', 'incline-bench', 'chair', 'support']);
  else if (
    /\bhip thrust\b/.test(n) &&
    ['Bodyweight', 'Dumbbells', 'Barbell', 'Plate'].includes(category)
  )
    groups.push(['bench', 'incline-bench', 'chair', 'support']);
  else if (/\bincline push ?up|incline pushup\b/.test(n))
    groups.push(['bench', 'incline-bench', 'chair', 'support', 'wall']);
  else if (/\bassisted\b/.test(n) && category === 'Bodyweight')
    groups.push(['support', 'chair', 'bench', 'wall']);
  if (/\brope\b/.test(n) && category === 'Cables') groups.push(['rope']);
  return groups;
}

function rangeOf(name, pattern, mechanic, difficulty) {
  const n = name.toLowerCase();
  if (pattern === 'hold' || /\bplank|wall sit|hollow hold|hang\b/.test(n)) return [15, 40];
  if (pattern === 'carry') return [20, 40];
  if (pattern === 'cardio') return [5, 10];
  if (pattern === 'calf') return [10, 15];
  if (pattern === 'core') return [8, 15];
  if ((mechanic ?? '').toLowerCase() === 'isolation') return [10, 15];
  if (difficulty === 'Intermediate') return [6, 10];
  return [8, 12];
}

function promotionScore(exercise, pattern) {
  const name = exercise.name;
  const words = name.split(/\s+/).length;
  let score = { Novice: 30, Beginner: 26, Intermediate: 14 }[exercise.difficulty] ?? 0;
  if ((exercise.mechanic ?? '').toLowerCase() === 'compound') score += 8;
  if (exercise.muscles.length >= 2) score += 4;
  if (exercise.instructions.length >= 3) score += 3;
  if (words <= 4) score += 6;
  else if (words <= 6) score += 3;
  else if (words > 7) score -= 6;
  if (pattern !== 'other') score += 6;
  const n = name.toLowerCase();
  const penalties = [
    [/alternating/, 2],
    [/seated/, 1],
    [/incline/, 1],
    [/decline/, 4],
    [/kneeling/, 3],
    [/prone/, 2],
    [/supine/, 2],
    [/single arm|one arm/, 1],
    [/reverse/, 2],
    [/close grip|wide grip/, 2],
    [/underhand|overhand/, 2],
    [/chest supported/, 2],
    [/isometric/, 2],
    [/pendlay/, 3],
    [/floor/, 1],
    [/half kneeling|tall kneeling/, 3],
    [/side lying/, 3],
    [/cross body/, 3],
    [/behind/, 4],
    [/guillotine/, 8],
    [/sissy|nordic/, 8],
  ];
  for (const [re, penalty] of penalties) if (re.test(n)) score -= penalty;
  return score;
}

/**
 * Select promoted exercises per category. `coreNames` / `coreTargets`
 * dedupe against the hand-written 54 (by normalised name and by the
 * video-mapping target), so promotion never duplicates a core move.
 */
function selectPromoted(byCategoryName, coreNames, coreTargets) {
  const promoted = [];
  const usedIds = new Set();
  const globalPatternCount = new Map();
  for (const [category, quota] of Object.entries(PROMOTE_QUOTAS)) {
    const pool = (byCategoryName.get(category) ?? [])
      .filter((exercise) => ['Novice', 'Beginner', 'Intermediate'].includes(exercise.difficulty))
      .filter((exercise) => exercise.videos.front || exercise.videos.side)
      .filter((exercise) => exercise.instructions.length >= (category === 'Cardio' ? 1 : 2))
      .filter((exercise) => !PROMOTE_EXCLUDE.test(exercise.name))
      .filter((exercise) => !/assisted.*(pull|chin)/i.test(exercise.name))
      .filter((exercise) => !(category === 'Barbell' && /\bsquat\b/i.test(exercise.name)))
      .filter(
        (exercise) =>
          category !== 'Cardio' ||
          /\b(bike|row erg|rower|ski erg|treadmill|elliptical|stair|stepper|recumbent|spin)\b/i.test(
            exercise.name,
          ),
      )
      .filter((exercise) => !coreTargets.has(`${category}|${exercise.name}`))
      // Removed from the core library on purpose (2026-12-26): do not let
      // the imported equivalents be promoted straight back in.
      .filter(
        (exercise) =>
          !['Bodyweight|Calf Raises', 'Bodyweight|Walking Calf Raises'].includes(
            `${category}|${exercise.name}`,
          ),
      )
      .filter(
        (exercise) =>
          !coreNames.has(
            exercise.name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, ' ')
              .trim(),
          ),
      )
      .map((exercise) => {
        const pattern = patternOf(exercise.name, category);
        const muscles = inferMuscles(exercise.name, exercise.muscles, pattern);
        return {
          exercise,
          pattern,
          muscles,
          score: promotionScore({ ...exercise, muscles }, pattern),
        };
      })
      .filter((entry) => entry.muscles.length > 0 && entry.pattern !== 'other');
    const chosen = [];
    const patternCount = new Map();
    const muscleCount = new Map();
    const seenNames = new Set();
    while (chosen.length < quota && pool.length) {
      let bestIndex = -1;
      let bestScore = -Infinity;
      pool.forEach((entry, index) => {
        const key = entry.exercise.name.toLowerCase();
        if (seenNames.has(key)) return;
        const patternCap = quota <= 8 ? quota : Math.ceil(quota / 3) + 2;
        if ((patternCount.get(entry.pattern) ?? 0) >= patternCap) return;
        let score = entry.score;
        score -= (patternCount.get(entry.pattern) ?? 0) * 6;
        score -=
          (globalPatternCount.get(entry.pattern) ?? 0) *
          (['forearm', 'calf', 'hold'].includes(entry.pattern) ? 4 : 1.5);
        score -= (muscleCount.get(entry.muscles[0]) ?? 0) * 3;
        if (score > bestScore) {
          bestScore = score;
          bestIndex = index;
        }
      });
      if (bestIndex < 0) break;
      const [entry] = pool.splice(bestIndex, 1);
      seenNames.add(entry.exercise.name.toLowerCase());
      patternCount.set(entry.pattern, (patternCount.get(entry.pattern) ?? 0) + 1);
      globalPatternCount.set(entry.pattern, (globalPatternCount.get(entry.pattern) ?? 0) + 1);
      muscleCount.set(entry.muscles[0], (muscleCount.get(entry.muscles[0]) ?? 0) + 1);
      chosen.push(entry);
    }
    for (const { exercise, pattern, muscles } of chosen) {
      const text = PATTERN_TEXT[pattern] ?? PATTERN_TEXT.other;
      const requires = requiresOf(category, exercise.name);
      const n = exercise.name.toLowerCase();
      let id = `mw-${exercise.id}`.slice(0, 60).replace(/-+$/, '');
      for (let suffix = 2; usedIds.has(id); suffix++) id = `${id.slice(0, 56)}-${suffix}`;
      usedIds.add(id);
      promoted.push({
        id,
        name: exercise.name,
        nameZh: nameZhOf(exercise.name),
        group: PATTERN_GROUP[pattern] ?? 'Full body',
        range: rangeOf(exercise.name, pattern, exercise.mechanic, exercise.difficulty),
        side:
          /\b(single arm|one arm|single leg|one leg|alternating|unilateral|split squat|lunge|step up|step-up|kickback|side plank|side bend)\b/.test(
            n,
          ) || undefined,
        weighted:
          ['Dumbbells', 'Kettlebells', 'Barbell', 'Plate', 'Cables', 'Medicine-Ball'].includes(
            category,
          ) || undefined,
        equipment: CATEGORY_EQUIPMENT_LABEL[category],
        muscles,
        requires: requires.length ? requires : undefined,
        avoidFor: avoidForOf(exercise.name, pattern),
        regularOnly:
          /\bswing\b/.test(n) ||
          (exercise.difficulty === 'Intermediate' && category === 'Barbell') ||
          (/\b(pull up|chin up)\b/.test(n) && !/assisted/.test(n)) ||
          undefined,
        difficulty: exercise.difficulty,
        pattern,
        sourceCategory: category,
        videos: exercise.videos,
        cue: text.cue,
        steps: text.steps,
        avoid: text.avoid,
        instructionsEn: exercise.instructions.slice(0, 6),
      });
    }
  }
  return promoted;
}

function renderCoreCatalog(promoted) {
  const entries = promoted.map((exercise) => `  ${JSON.stringify(exercise)},`).join('\n');
  const nameZh = promoted
    .map((exercise) => `  ${quote(exercise.name)}: ${quote(exercise.nameZh)},`)
    .join('\n');
  return `// Generated by scripts/build-exercise-index.mjs — do not edit by hand.
// Core-catalogue exercises promoted from the imported MuscleWiki data
// (data/musclewiki-workout) with planner parameters inferred in the build
// script: muscles, equipment requirements, injury avoid-list, rep range,
// difficulty, movement pattern, Chinese name, and template cue/steps.
// Original English instructions are kept in instructionsEn for detail view.
// Videos are hotlinked; the female variant replaces "/male-" with "/female-".

import type { Muscle } from './muscles';

export type PromotedExercise = {
  id: string;
  name: string;
  nameZh: string;
  group: string;
  range: [number, number];
  side?: boolean;
  weighted?: boolean;
  equipment: string;
  muscles: Muscle[];
  requires?: string[][];
  avoidFor: string[];
  regularOnly?: boolean;
  difficulty: string;
  pattern: string;
  sourceCategory: string;
  videos: { front: string | null; side: string | null };
  cue: string;
  steps: string[];
  avoid: string;
  instructionsEn: string[];
};

export const PROMOTED_EXERCISES: PromotedExercise[] = [
${entries}
];

/** English exercise name -> Chinese name, for locale lookup via t(). */
export const PROMOTED_NAME_ZH: Record<string, string> = {
${nameZh}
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
  for (const [coreId, video] of Object.entries(CORE_EXTERNAL_VIDEOS))
    coreEntries.push([coreId, video]);
  // Promote a curated slice into the core catalogue. Dedupe against the
  // hand-written 54 by their names (parsed from source) and by the
  // video-mapping targets above.
  const coreSource =
    (await readFile(path.join(root, 'src', 'lib', 'exercise-catalog.ts'), 'utf8')) +
    (await readFile(path.join(root, 'src', 'lib', 'training.ts'), 'utf8'));
  const coreNames = new Set(
    [...coreSource.matchAll(/name: '([^']+)'/g)].map((match) =>
      match[1]
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim(),
    ),
  );
  const coreTargets = new Set(
    Object.values(CORE_VIDEO_MAP).map((target) => `${target.category}|${target.name}`),
  );
  const promoted = selectPromoted(byCategoryName, coreNames, coreTargets);
  const promotedByCategory = {};
  for (const exercise of promoted)
    promotedByCategory[exercise.sourceCategory] =
      (promotedByCategory[exercise.sourceCategory] ?? 0) + 1;
  const fullZh = promoted.filter((exercise) => !/[A-Za-z]/.test(exercise.nameZh)).length;
  await writeFile(
    path.join(root, 'src', 'lib', 'core-catalog.generated.ts'),
    renderCoreCatalog(promoted),
  );
  console.log(
    `Promoted core exercises: ${promoted.length} ${JSON.stringify(promotedByCategory)} ` +
      `full-Chinese names ${fullZh}/${promoted.length} -> src/lib/core-catalog.generated.ts`,
  );
  for (const exercise of promoted)
    coreEntries.push([
      exercise.id,
      {
        name: exercise.name,
        category: exercise.sourceCategory,
        front: exercise.videos.front,
        side: exercise.videos.side,
      },
    ]);
  await writeFile(coreVideosPath, renderCoreVideos(coreEntries));
  console.log(`Core videos mapped: ${coreEntries.length} -> src/lib/core-videos.generated.ts`);
}

await main();
