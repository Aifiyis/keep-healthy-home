import { muscleNames, type Muscle } from './muscles';
import { exercises, type Exercise } from './training';
import type { Plan, Profile } from './plan';

type Tags = {
  muscles: readonly Muscle[];
  // Each group is required. Any one item within a group satisfies that requirement.
  requires?: readonly (readonly string[])[];
  avoidFor?: readonly string[];
  videoId?: string;
  regularOnly?: boolean;
};

export type CatalogExercise = Exercise & Tags;

const tags: Record<string, Tags> = {
  squat: { muscles: ['quadriceps', 'glutes'], requires: [['chair', 'bench', 'incline-bench']] },
  press: {
    muscles: ['chest', 'triceps'],
    requires: [['dumbbells'], ['bench', 'incline-bench']],
    avoidFor: ['Shoulder'],
  },
  row: { muscles: ['back', 'biceps'], requires: [['dumbbells'], ['incline-bench']] },
  bridge: { muscles: ['glutes'] },
  heel: { muscles: ['abdominals'] },
  calf: { muscles: ['calves'], requires: [['support', 'wall']], avoidFor: ['Ankle / foot'] },
  split: {
    muscles: ['quadriceps', 'glutes'],
    requires: [['support', 'wall']],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
  },
  pushup: {
    muscles: ['chest', 'triceps'],
    requires: [['wall']],
    avoidFor: ['Shoulder', 'Wrist / hand'],
  },
  bird: { muscles: ['abdominals', 'obliques'], avoidFor: ['Wrist / hand'] },
  curl: {
    muscles: ['biceps'],
    requires: [['dumbbells'], ['bench', 'incline-bench', 'chair']],
    avoidFor: ['Elbow'],
  },
};

const supplemental: CatalogExercise[] = [
  {
    id: 'march',
    name: 'Marching in place',
    group: 'Warm-up & cardio',
    range: [20, 30],
    equipment: 'None',
    muscles: [],
    cue: 'Stand tall. Easy breathing.',
    steps: [
      'Stand tall with feet hip width apart, near a wall or chair if you want something to touch.',
      'March on the spot, lifting each knee to a comfortable height and swinging your arms gently.',
      'Keep the pace conversational. Count each step with the left foot.',
    ],
    avoid: 'Avoid rushing or lifting your knees higher than feels easy.',
    swap: 'Walk gently on the spot if marching bothers your hips or knees.',
  },
  // Video IDs from Workout Cool's MIT-licensed data/sample-exercises.csv.
  {
    id: 'wc-barbell-reverse-lunge',
    name: 'Barbell alternating reverse lunge',
    group: 'Legs',
    range: [6, 10],
    side: true,
    weighted: true,
    equipment: 'Barbell and plates',
    requires: [['barbell']],
    muscles: ['quadriceps', 'glutes'],
    videoId: 'NmfQzqGktgs',
    avoidFor: ['Knee', 'Hip', 'Ankle / foot', 'Lower back', 'Shoulder', 'Upper back / neck'],
    cue: 'Step back softly. Keep your front foot planted.',
    steps: [
      'Start with a light bar supported across your upper back.',
      'Step back with one leg and bend both knees to a comfortable depth.',
      'Press through the front foot to stand, then alternate sides.',
    ],
    avoid: 'Avoid loading the bar until you can balance through the whole movement.',
  },
  {
    id: 'wc-cable-face-pull',
    name: 'Cable face pull',
    group: 'Shoulders & upper back',
    range: [10, 15],
    weighted: true,
    equipment: 'Cable machine + rope attachment',
    requires: [['cable'], ['rope']],
    muscles: ['shoulders', 'traps'],
    videoId: '3ZViIERC1QQ',
    avoidFor: ['Shoulder', 'Upper back / neck', 'Elbow', 'Wrist / hand'],
    cue: 'Pull the rope apart. Keep your ribs steady.',
    steps: [
      'Set a rope attachment around eye height and take a balanced stance.',
      'Pull the ends towards either side of your face with a controlled range.',
      'Straighten your arms slowly without letting the stack drop.',
    ],
    avoid: 'Avoid leaning back or using momentum.',
  },
  {
    id: 'wc-bench-hops',
    name: 'Bench hops',
    group: 'Plyometrics',
    range: [5, 8],
    equipment: 'Stable flat bench',
    requires: [['bench']],
    muscles: ['quadriceps', 'calves'],
    videoId: 'R3TCOHRwCl8',
    regularOnly: true,
    avoidFor: [
      'Lower back',
      'Upper back / neck',
      'Shoulder',
      'Elbow',
      'Wrist / hand',
      'Hip',
      'Knee',
      'Ankle / foot',
    ],
    cue: 'Land quietly. Reset your balance between jumps.',
    steps: [
      'Stand with feet shoulder-width apart in front of a low, stable bench.',
      'Bend your hips and knees slightly, then jump over the bench with both feet.',
      'Land softly with your knees bent and regain your balance before repeating.',
    ],
    avoid: 'Avoid high jumps, hard landings or hopping when fatigued.',
  },
  {
    id: 'bodyweight-squat',
    name: 'Bodyweight squat',
    group: 'Legs',
    range: [8, 12],
    equipment: 'None',
    muscles: ['quadriceps', 'glutes'],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
    cue: 'Sit down between your hips and stand smoothly.',
    steps: [
      'Stand with feet in a comfortable stance.',
      'Bend your knees and hips to a comfortable depth.',
      'Push the floor away and stand tall.',
    ],
    avoid: 'Avoid forcing depth or letting your heels lift.',
  },
  {
    id: 'heel-dig-bridge',
    name: 'Heel-dig bridge',
    group: 'Posterior chain',
    range: [8, 12],
    equipment: 'Floor',
    muscles: ['hamstrings', 'glutes'],
    avoidFor: ['Hip', 'Knee'],
    cue: 'Press through your heels and lift only as far as you can control.',
    steps: [
      'Lie with knees bent and heels a little farther away than in a standard bridge.',
      'Press the heels down and lift your hips a small distance.',
      'Pause briefly and lower under control.',
    ],
    avoid: 'Avoid arching your back to lift higher.',
  },
  {
    id: 'prone-w',
    name: 'Prone W raise',
    group: 'Upper back',
    range: [8, 12],
    equipment: 'Floor',
    muscles: ['back', 'traps', 'shoulders'],
    avoidFor: ['Shoulder', 'Upper back / neck'],
    cue: 'Draw your shoulder blades back gently.',
    steps: [
      'Lie face down with elbows bent and arms arranged like a W.',
      'Keep your gaze down and lift your hands and elbows slightly.',
      'Pause and lower slowly.',
    ],
    avoid: 'Avoid shrugging or lifting your chest to gain height.',
  },
  {
    id: 'dumbbell-wrist-extension',
    name: 'Dumbbell wrist extension',
    group: 'Forearms',
    range: [10, 15],
    weighted: true,
    side: true,
    equipment: 'Dumbbell + stable seat',
    muscles: ['forearms'],
    requires: [['dumbbells'], ['bench', 'incline-bench', 'chair']],
    avoidFor: ['Wrist / hand', 'Elbow'],
    cue: 'Keep your forearm still and use a very light weight.',
    steps: [
      'Sit and rest your forearm on your thigh, palm down, with the wrist just past the knee.',
      'Lift the back of your hand through a comfortable range.',
      'Lower slowly and repeat on the other side.',
    ],
    avoid: 'Avoid moving the elbow or forcing the wrist past its comfortable range.',
  },
];

export const exerciseCatalog: CatalogExercise[] = [
  ...exercises.map((exercise) => ({ ...exercise, ...tags[exercise.id] })),
  ...supplemental,
];

const catalogById = new Map(exerciseCatalog.map((exercise) => [exercise.id, exercise]));

export const catalogExercise = (id: string) => catalogById.get(id);

export function matchingExercises(profile: Pick<Profile, 'equipment' | 'injuries' | 'experience'>) {
  const owned = new Set(profile.equipment);
  const injuries = new Set(profile.injuries.map(({ area }) => area));
  return exerciseCatalog.filter(
    (exercise) =>
      (!exercise.regularOnly || profile.experience === 'regular') &&
      !exercise.avoidFor?.some((area) => injuries.has(area)) &&
      (!exercise.requires || exercise.requires.every((group) => group.some((id) => owned.has(id)))),
  );
}

export function missingMuscles(targets: readonly Muscle[], candidates: readonly CatalogExercise[]) {
  const covered = new Set(candidates.flatMap((exercise) => exercise.muscles));
  return [...new Set(targets)].filter((muscle) => !covered.has(muscle));
}

export function requireMuscleCoverage(
  targets: readonly Muscle[],
  candidates: readonly CatalogExercise[],
) {
  const missing = missingMuscles(targets, candidates);
  if (missing.length) {
    throw new Error(
      `No matching exercise for ${muscleNames(missing)} with the current equipment and limitations.`,
    );
  }
}

export const focusExerciseCount = (minutes: number) =>
  Math.min(6, Math.max(1, Math.floor((minutes - 3) / 5)));

/** Pick movements covering the most remaining targets, keeping catalogue order on ties. */
export function coverageExercises(
  targets: readonly Muscle[],
  candidates: readonly CatalogExercise[],
) {
  requireMuscleCoverage(targets, candidates);
  const pending = new Set(targets);
  const selected: CatalogExercise[] = [];
  while (pending.size) {
    const score = (exercise: CatalogExercise) =>
      exercise.muscles.filter((muscle) => pending.has(muscle)).length;
    const best = candidates.reduce((first, next) => (score(next) > score(first) ? next : first));
    selected.push(best);
    best.muscles.forEach((muscle) => pending.delete(muscle));
  }
  return selected;
}

export function planMuscles(plan: Plan) {
  const scheduled = new Set(plan.workouts.flatMap((workout) => workout.exerciseIds));
  return new Set(
    plan.exercises.flatMap((exercise) =>
      scheduled.has(exercise.id)
        ? (catalogExercise(exercise.catalogId ?? exercise.demo ?? '')?.muscles ?? [])
        : [],
    ),
  );
}
