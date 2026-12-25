import { catalogExercise, type CatalogExercise } from './exercise-catalog';
import type { Muscle } from './muscles';
import { isDemoId, planSchema, type Plan, type PlanExercise, type Profile } from './plan';

export type BuilderItem = {
  key: string;
  exercise: PlanExercise;
  muscles: Muscle[];
  sets: number;
};

export const BUILDER_DRAFT_KEY = 'hermes-workout:builder-draft';

export function coreToPlanExercise(e: CatalogExercise, sets = 2): PlanExercise {
  return {
    id: e.id,
    catalogId: e.id,
    name: e.name,
    demo: isDemoId(e.id) ? e.id : undefined,
    group: e.group,
    equipment: e.equipment,
    sets: { start: sets, max: Math.max(sets, 3) },
    reps: e.range,
    perSide: e.side,
    weighted: e.weighted,
    restSec: e.weighted ? 90 : 60,
    cue: e.cue,
    steps: e.steps.slice(0, 8),
    avoid: e.avoid.slice(0, 300),
    swap: e.swap,
  };
}

export function builderItem(exercise: PlanExercise, muscles: Muscle[], sets = 2): BuilderItem {
  return {
    key: `${exercise.id}-${Math.random().toString(36).slice(2, 8)}`,
    exercise: { ...exercise, sets: { start: sets, max: Math.max(sets, exercise.sets.max) } },
    muscles,
    sets,
  };
}

export function coreBuilderItem(id: string, sets = 2): BuilderItem | null {
  const e = catalogExercise(id);
  return e ? builderItem(coreToPlanExercise(e, sets), [...e.muscles], sets) : null;
}

export function builderTotals(items: BuilderItem[]) {
  const sets = items.reduce((sum, item) => sum + item.sets, 0);
  return { exercises: items.length, sets, minutes: Math.max(5, Math.round(sets * 2.2)) };
}

export function builderMuscleSets(items: BuilderItem[]): Partial<Record<Muscle, number>> {
  const counts: Partial<Record<Muscle, number>> = {};
  for (const item of items)
    for (const muscle of item.muscles) counts[muscle] = (counts[muscle] ?? 0) + item.sets;
  return counts;
}

export function loadBuilderDraft(): BuilderItem[] {
  try {
    const raw = localStorage.getItem(BUILDER_DRAFT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BuilderItem[];
    return Array.isArray(parsed)
      ? parsed.filter((item) => item?.exercise?.id && item?.exercise?.name)
      : [];
  } catch {
    return [];
  }
}

export function saveBuilderDraft(items: BuilderItem[]) {
  try {
    localStorage.setItem(BUILDER_DRAFT_KEY, JSON.stringify(items));
  } catch {
    // Draft simply will not persist on this device.
  }
}

const WARMUP = [
  'March or walk gently for 3 minutes',
  '6 slow sit-to-stands',
  '6 gentle wall push-ups',
  'Practise your first exercise with no weight',
];
const PROGRESSION =
  'Sets build from {start} to {max} over the plan. Once you reach the top of the rep range on every set for two sessions, with controlled movement and spare repetitions, use the smallest weight increase. Never increase weight and sets in the same session.';
const SAFETY = [
  'This plan is general guidance, not medical advice. Check with a clinician first if you have a recent injury, surgery, pregnancy or a heart condition.',
  'Leave 2–3 good repetitions in reserve on every set.',
  'Stop if you feel sharp, spreading or increasing pain, dizziness or chest discomfort.',
];

/**
 * Turn a hand-built list into a weekly plan: exercises are dealt round-robin
 * into as many rotating workouts as the chosen training days support (max 4),
 * keeping the same 8-week set progression as the built-in planner.
 */
export function manualPlan(items: BuilderItem[], profile?: Profile): Plan {
  if (!items.length) throw new Error('Add at least one exercise first.');
  const days = [...new Set(profile?.days?.length ? profile.days : [1, 3, 5])].sort((a, b) => a - b);
  const rotations = Math.max(1, Math.min(4, days.length, items.length));
  const byId = new Map<string, PlanExercise>();
  for (const item of items)
    if (!byId.has(item.exercise.id)) byId.set(item.exercise.id, item.exercise);
  const workouts = Array.from({ length: rotations }, (_, i) => {
    const ids = items.filter((_, index) => index % rotations === i).map((item) => item.exercise.id);
    return {
      id: String.fromCharCode(65 + i),
      name: `Workout ${String.fromCharCode(65 + i)}`,
      focus: 'Hand-built session',
      exerciseIds: [...new Set(ids)].slice(0, 12),
    };
  }).filter((w) => w.exerciseIds.length);
  const used = new Set(workouts.flatMap((w) => w.exerciseIds));
  return planSchema.parse({
    version: 1,
    source: 'builtin',
    createdAt: Date.now(),
    title: 'Your hand-built home strength plan',
    summary:
      'Eight weeks of steady strength work built from the exercises you picked. Start light and build gradually.',
    weeks: 8,
    days,
    minutes: profile?.minutes ?? builderTotals(items).minutes,
    exercises: [...byId.values()].filter((e) => used.has(e.id)).slice(0, 40),
    workouts,
    warmup: WARMUP,
    progression: PROGRESSION.replace('{start}', '1').replace('{max}', '3'),
    safety: SAFETY,
    checkInLabel: 'Discomfort',
  });
}

export type TemplateKind = 'full-body' | 'upper-lower' | 'push-pull-legs';

/** Preset profiles for the ready-made templates, fed to the built-in planner. */
export function templateProfile(kind: TemplateKind, base?: Profile): Profile {
  const common: Profile = base ?? {
    experience: 'new',
    goals: ['Get stronger'],
    injuries: [],
    equipment: ['dumbbells', 'bench', 'chair', 'wall', 'support', 'mat'],
    days: [1, 3, 5],
    minutes: 30,
  };
  if (kind === 'upper-lower')
    return {
      ...common,
      days: [1, 2, 4, 5],
      targetMuscles: ['chest', 'back', 'shoulders', 'quadriceps', 'glutes', 'abdominals'],
    };
  if (kind === 'push-pull-legs')
    return {
      ...common,
      days: [1, 3, 5],
      targetMuscles: [
        'chest',
        'shoulders',
        'triceps',
        'back',
        'biceps',
        'quadriceps',
        'hamstrings',
      ],
    };
  return { ...common, days: [1, 3, 5], targetMuscles: [] };
}
