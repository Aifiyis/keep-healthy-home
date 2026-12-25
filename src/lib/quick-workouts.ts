/**
 * Quick workouts: the 116 ready-made MuscleWiki workout sessions
 * (musclewiki.com/workouts), vendored under data/musclewiki-routines/ and
 * compiled by scripts/build-quick-workouts.mjs into
 * quick-workouts.generated.ts (loaded lazily by the Quick tab).
 *
 * These are single sessions, not multi-day routines: each one starts
 * immediately through the existing draft/extra-exercise flow. Exercises are
 * mapped to our imported library (video) and, where possible, to the core
 * catalog; unmapped exercises keep their original name, sets/reps and
 * English steps as a text fallback.
 */
import { builderItem, coreBuilderItem, type BuilderItem } from './builder';
import type { Muscle } from './muscles';
import type { PlanExercise } from './plan';

export type QuickLevel = 'Novice' | 'Beginner' | 'Intermediate' | 'Advanced';
export type QuickGoal = 'Gain Muscle' | 'Get Stronger' | 'Lose Body Fat';

export type QuickExercise = {
  /** Original MuscleWiki exercise name. */
  name: string;
  /** Term-combination Chinese name (may retain some English words). */
  nameZh: string;
  slug: string;
  /** Original equipment category, e.g. "Dumbbells", "Band", "Bodyweight". */
  category: string;
  /** This app's equipment id for the category (bodyweight for 自重). */
  equipmentId: string;
  sets: number;
  /** "reps" or "duration" (seconds) as prescribed. */
  measure: string;
  /** Prescribed count as printed on the site, e.g. "10", "8-12", "30-60". */
  count: string;
  /** Parsed [low, high] reps or seconds, when the count is numeric. */
  reps: [number, number] | null;
  muscles: Muscle[];
  /** Original English steps (text fallback / modal guide). */
  steps: string[];
  /** Demonstration video from the imported library, when mapped. */
  video?: { front: string; side?: string };
  /** Core catalog id, when the exercise also exists in the core library. */
  catalogId?: string;
  /** Imported-library id, when mapped to the 1,576-exercise index. */
  importedId?: string;
};

export type QuickWorkout = {
  slug: string;
  title: string;
  titleZh: string;
  level: QuickLevel;
  goal: QuickGoal;
  description: string;
  /** App equipment ids the session needs (bodyweight = 自重, always owned). */
  equipmentIds: string[];
  muscles: Muscle[];
  /** Estimated minutes from total sets (same formula as the builder). */
  minutes: number;
  exercises: QuickExercise[];
};

const ALWAYS_OWNED = new Set(['bodyweight', 'wall', 'support', 'chair', 'mat']);

/** Equipment the user still needs for this session (empty = ready to go). */
export function missingEquipment(workout: QuickWorkout, owned: readonly string[]): string[] {
  const have = new Set(owned);
  return workout.equipmentIds.filter((id) => !ALWAYS_OWNED.has(id) && !have.has(id));
}

/** Sessions the user can do with their equipment first, then the rest;
 *  original MuscleWiki list order is preserved within each group. */
export function sortQuickWorkouts(
  workouts: readonly QuickWorkout[],
  owned: readonly string[],
): QuickWorkout[] {
  return [...workouts].sort(
    (a, b) => missingEquipment(a, owned).length - missingEquipment(b, owned).length,
  );
}

const WEIGHTED = new Set([
  'dumbbells',
  'kettlebell',
  'barbell',
  'plate',
  'cable',
  'machine',
  'smith-machine',
  'medicine-ball',
]);

/** PlanExercise for the detail modal / builder, preserving the prescribed
 *  sets and reps. Core-mapped exercises reuse the catalog entry (Chinese
 *  cue/steps); others carry the original English steps and mapped video. */
export function quickPlanExercise(item: QuickExercise): PlanExercise {
  if (item.catalogId) {
    const core = coreBuilderItem(item.catalogId, item.sets);
    if (core) {
      return {
        ...core.exercise,
        reps: item.reps ?? core.exercise.reps,
        video: item.video ?? core.exercise.video,
      };
    }
  }
  const steps = (item.steps.length ? item.steps : [item.name]).slice(0, 8);
  return {
    id: `mw-${item.slug}`.slice(0, 60),
    name: (item.nameZh || item.name).slice(0, 80),
    group: item.category.slice(0, 40),
    equipment: item.category.slice(0, 120),
    sets: { start: item.sets, max: Math.max(item.sets, 3) },
    reps: item.reps ?? [8, 12],
    weighted: WEIGHTED.has(item.equipmentId),
    restSec: WEIGHTED.has(item.equipmentId) ? 90 : 60,
    cue: steps[0].slice(0, 200),
    steps: steps.map((step) => step.slice(0, 300)),
    avoid: '',
    video: item.video,
  };
}

/** Convert a session into builder items so "start" reuses the existing
 *  one-off draft (extra exercises) flow in App. */
export function quickWorkoutItems(workout: QuickWorkout): BuilderItem[] {
  return workout.exercises.map((item) =>
    builderItem(quickPlanExercise(item), item.muscles, item.sets),
  );
}
