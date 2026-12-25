import type { Muscle } from './muscles';
import type { PlanExercise } from './plan';

/**
 * Imported exercise library: 1,576 MuscleWiki exercises in 17 equipment
 * categories, built into public/exercise-index/*.json shards by
 * scripts/build-exercise-index.mjs from data/musclewiki-workout.
 * Videos are hotlinked mp4s on media.musclewiki.com (male front/side);
 * see femaleVideoUrl for the female variant.
 */
export type ImportedExercise = {
  /** Globally unique: `<category-slug>-<name-slug>`, `-2`/`-3` on repeats. */
  id: string;
  name: string;
  /** Original category name, e.g. 'Dumbbells', 'Medicine-Ball'. */
  category: string;
  /** Original equipmentNeeded value from the source data. */
  equipment: string;
  /** Mapped to this app's muscle ids; may be empty when the source had none. */
  muscles: Muscle[];
  difficulty: string | null;
  force: string | null;
  mechanic: string | null;
  videos: { front: string | null; side: string | null };
  /** Cleaned steps (numbering stripped), at most 8, each at most 300 chars. */
  instructions: string[];
};

export type ImportedCategory = {
  slug: string;
  /** Original category name as it appears in ImportedExercise.category. */
  name: string;
  nameZh: string;
  /** This app's equipment id for the category (see EQUIPMENT in plan.ts;
   *  categories without a selectable counterpart get their own id). */
  equipmentId: string;
};

/** Display order; keep in sync with CATEGORIES in scripts/build-exercise-index.mjs. */
export const CATEGORIES: readonly ImportedCategory[] = [
  { slug: 'bodyweight', name: 'Bodyweight', nameZh: '自重', equipmentId: 'bodyweight' },
  { slug: 'dumbbells', name: 'Dumbbells', nameZh: '哑铃', equipmentId: 'dumbbells' },
  { slug: 'barbell', name: 'Barbell', nameZh: '杠铃', equipmentId: 'barbell' },
  { slug: 'band', name: 'Band', nameZh: '弹力带', equipmentId: 'bands' },
  { slug: 'kettlebells', name: 'Kettlebells', nameZh: '壶铃', equipmentId: 'kettlebell' },
  { slug: 'cables', name: 'Cables', nameZh: '绳索机', equipmentId: 'cable' },
  { slug: 'machine', name: 'Machine', nameZh: '固定器械', equipmentId: 'machine' },
  {
    slug: 'smith-machine',
    name: 'Smith-Machine',
    nameZh: '史密斯机',
    equipmentId: 'smith-machine',
  },
  { slug: 'cardio', name: 'Cardio', nameZh: '有氧器械', equipmentId: 'cardio' },
  { slug: 'medicine-ball', name: 'Medicine-Ball', nameZh: '药球', equipmentId: 'medicine-ball' },
  { slug: 'plate', name: 'Plate', nameZh: '杠铃片', equipmentId: 'plate' },
  { slug: 'bosu-ball', name: 'Bosu-Ball', nameZh: '波速球', equipmentId: 'bosu-ball' },
  { slug: 'trx', name: 'TRX', nameZh: 'TRX 悬吊', equipmentId: 'trx' },
  { slug: 'stretches', name: 'Stretches', nameZh: '拉伸', equipmentId: 'stretches' },
  { slug: 'yoga', name: 'Yoga', nameZh: '瑜伽', equipmentId: 'yoga' },
  { slug: 'recovery', name: 'Recovery', nameZh: '康复训练', equipmentId: 'recovery' },
  { slug: 'vitruvian', name: 'Vitruvian', nameZh: 'Vitruvian', equipmentId: 'vitruvian' },
];

const categoryBySlug = new Map(CATEGORIES.map((category) => [category.slug, category]));
const categoryByName = new Map(CATEGORIES.map((category) => [category.name, category]));

const categoryCache = new Map<string, Promise<ImportedExercise[]>>();
let allCache: Promise<ImportedExercise[]> | null = null;

/** Load one category shard, cached in memory. Failed loads are evicted so a
 *  later call retries instead of replaying the failure. */
export function loadCategory(slug: string): Promise<ImportedExercise[]> {
  if (!categoryBySlug.has(slug))
    return Promise.reject(new Error(`Unknown exercise category: ${slug}`));
  let pending = categoryCache.get(slug);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(`${import.meta.env.BASE_URL}exercise-index/${slug}.json`);
      if (!response.ok)
        throw new Error(`Failed to load exercise index ${slug}: HTTP ${response.status}`);
      return (await response.json()) as ImportedExercise[];
    })();
    categoryCache.set(slug, pending);
    pending.catch(() => {
      if (categoryCache.get(slug) === pending) categoryCache.delete(slug);
    });
  }
  return pending;
}

/** Load every category shard in parallel (CATEGORIES order), cached. */
export function loadAllImported(): Promise<ImportedExercise[]> {
  if (!allCache) {
    allCache = Promise.all(CATEGORIES.map((category) => loadCategory(category.slug))).then(
      (shards) => shards.flat(),
    );
    allCache.catch(() => {
      allCache = null;
    });
  }
  return allCache;
}

/**
 * Female variant of a MuscleWiki video URL: `/male-` becomes `/female-`.
 * Only about 85% of exercises actually have a female video, so players
 * should fall back to the original URL on error. URLs without `/male-`
 * (including already-female ones) are returned unchanged.
 */
export function femaleVideoUrl(url: string): string;
export function femaleVideoUrl(url: null | undefined): null;
export function femaleVideoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.replace('/male-', '/female-');
}

export type ImportedFilter = {
  /** Free text; every whitespace-separated token must match name, category,
   *  equipment or a muscle id (case-insensitive substring). */
  query?: string;
  /** Category slug ('band') or original name ('Band'). */
  category?: string;
  /** This app's equipment ids. Empty/omitted means all equipment; when any
   *  are selected, matching categories plus Bodyweight stay visible. */
  equipmentIds?: readonly string[];
  muscle?: Muscle | string;
  difficulty?: string;
  force?: string;
};

const matchesText = (value: string | null, wanted: string | undefined) =>
  !wanted || (value !== null && value.toLowerCase() === wanted.trim().toLowerCase());

export function filterImported(
  list: readonly ImportedExercise[],
  filter: ImportedFilter = {},
): ImportedExercise[] {
  const tokens = (filter.query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const wantedCategory = filter.category?.trim().toLowerCase();
  const categoryMeta = wantedCategory
    ? (categoryBySlug.get(wantedCategory) ??
      CATEGORIES.find((category) => category.name.toLowerCase() === wantedCategory))
    : undefined;
  const equipmentIds = filter.equipmentIds ?? [];

  return list.filter((exercise) => {
    if (wantedCategory) {
      const matches = categoryMeta
        ? exercise.category === categoryMeta.name
        : exercise.category.toLowerCase() === wantedCategory;
      if (!matches) return false;
    }
    if (equipmentIds.length) {
      const equipmentId = categoryByName.get(exercise.category)?.equipmentId;
      if (
        exercise.category !== 'Bodyweight' &&
        !(equipmentId && equipmentIds.includes(equipmentId))
      )
        return false;
    }
    if (filter.muscle && !(exercise.muscles as string[]).includes(filter.muscle)) return false;
    if (!matchesText(exercise.difficulty, filter.difficulty)) return false;
    if (!matchesText(exercise.force, filter.force)) return false;
    if (tokens.length) {
      const haystack =
        `${exercise.name} ${exercise.category} ${exercise.equipment} ${exercise.muscles.join(' ')}`.toLowerCase();
      if (!tokens.every((token) => haystack.includes(token))) return false;
    }
    return true;
  });
}

const truncate = (text: string, max: number) => (text.length > max ? text.slice(0, max) : text);

const clampSets = (value: number) => Math.min(6, Math.max(1, Math.round(value) || 1));

function defaultReps(exercise: ImportedExercise): [number, number] {
  // Holds are timed: the plan's rep range doubles as seconds, as in the
  // core library's plank/wall-sit ranges.
  if (exercise.force?.toLowerCase() === 'hold') return [20, 40];
  if (exercise.mechanic?.toLowerCase() === 'isolation') return [10, 15];
  if (exercise.difficulty?.toLowerCase() === 'advanced') return [6, 10];
  return [8, 12];
}

/**
 * Convert an imported exercise to a plan exercise that satisfies
 * planExerciseSchema (field lengths clamped/truncated to its limits).
 * `sets` accepts a plain count or a {start, max} progression;
 * it defaults to building from 2 sets to 3.
 */
export function importedToPlanExercise(
  exercise: ImportedExercise,
  sets: number | { start: number; max: number } = { start: 2, max: 3 },
): PlanExercise {
  const start = clampSets(typeof sets === 'number' ? sets : sets.start);
  const max = Math.max(start, clampSets(typeof sets === 'number' ? sets : sets.max));
  const steps = exercise.instructions
    .map((step) => truncate(step.trim(), 300))
    .filter(Boolean)
    .slice(0, 8);
  return {
    id: truncate(exercise.id || 'imported-exercise', 60),
    name: truncate(exercise.name || 'Imported exercise', 80),
    group: truncate(categoryByName.get(exercise.category)?.nameZh ?? exercise.category, 40),
    equipment: truncate(exercise.equipment || exercise.category || 'Bodyweight', 120),
    sets: { start, max },
    reps: defaultReps(exercise),
    restSec: 60,
    cue: truncate(exercise.instructions[0]?.trim() ?? '', 200),
    steps: steps.length
      ? steps
      : ['Follow the video demonstration and move slowly through a comfortable range.'],
    avoid:
      'Stop if you feel sharp or increasing pain. Use a load and range you can control, ' +
      'and keep every repetition slow and steady.',
  };
}
