import {
  isDemoId,
  MAX_WORKOUTS,
  planSchema,
  type Plan,
  type PlanExercise,
  type Profile,
} from './plan';
import {
  catalogExercise,
  coverageExercises,
  focusExerciseCount,
  matchingExercises,
} from './exercise-catalog';
import { muscleNames } from './muscles';
import { english, type Translate } from './i18n';
import type { Exercise } from './training';

const WEEKS = 8;

const injuryNotes: Record<string, string> = {
  'Lower back':
    'Lower back: sets are capped at two and floor work stays small and controlled. Stop an exercise if your back pain spreads or increases.',
  'Upper back / neck':
    'Upper back / neck: keep your head in line with your spine and avoid shrugging. Reduce the weight or range if your neck tightens.',
  Shoulder:
    'Shoulder: pressing exercises are left out. Rows stay light and the range stays small. Stop if you feel a pinch or sharp pain at the shoulder.',
  Elbow:
    'Elbow: curls are left out. Keep rows light and stop if the elbow joint aches during or after a session.',
  'Wrist / hand':
    'Wrist / hand: wall push-ups and bird dogs, which load the wrists, are left out. Keep wrists straight when holding dumbbells.',
  Hip: 'Hip: split squats are left out. Keep ranges small and stop if you feel pinching at the front of the hip.',
  Knee: 'Knee: split squats are left out and sit-to-stands should use a higher seat so your knees bend less. Stop if the knee clicks painfully or swells.',
  'Ankle / foot':
    'Ankle / foot: calf raises and split squats are left out. Wear supportive shoes and stop if you feel sharp ankle or foot pain.',
};

const checkInShort: Record<string, string> = {
  'Lower back': 'Back',
  'Upper back / neck': 'Upper back',
  'Wrist / hand': 'Wrist',
  'Ankle / foot': 'Ankle',
};

const sets = {
  new: { start: 1, max: 2 },
  returning: { start: 1, max: 3 },
  regular: { start: 2, max: 3 },
} as const;

// Four deliberately different templates. The scorer below also rewards
// equipment the person actually selected and penalises repeating an
// exercise in another rotation, so A-D do not collapse into A/B twice.
const templates: string[][] = [
  [
    'goblet-squat',
    'squat',
    'kettlebell-goblet-squat',
    'press',
    'dumbbell-floor-press',
    'row',
    'one-arm-dumbbell-row',
    'band-row',
    'bridge',
    'heel',
    'dead-bug',
    'calf',
  ],
  [
    'split',
    'reverse-lunge',
    'dumbbell-step-up',
    'pushup',
    'incline-push-up',
    'band-chest-press',
    'band-face-pull',
    'cable-row',
    'heel-dig-bridge',
    'marching-glute-bridge',
    'bird',
    'curl',
    'hammer-curl',
  ],
  [
    'dumbbell-romanian-deadlift',
    'kettlebell-deadlift',
    'barbell-romanian-deadlift',
    'dumbbell-overhead-press',
    'band-overhead-press',
    'assisted-pull-up',
    'dead-hang',
    'wall-sit',
    'bodyweight-squat',
    'forearm-plank',
    'side-plank',
    'dumbbell-lateral-raise',
    'overhead-triceps-extension',
    'cable-triceps-pushdown',
  ],
  [
    'kettlebell-swing',
    'wc-barbell-reverse-lunge',
    'bodyweight-squat',
    'barbell-floor-press',
    'band-pull-apart',
    'wc-cable-face-pull',
    'prone-w',
    'band-glute-bridge-abduction',
    'superman',
    'dead-bug',
    'suitcase-carry',
    'cardio-machine-intervals',
    'steady-cardio-machine',
    'single-leg-calf-raise',
    'dumbbell-wrist-extension',
  ],
];
const specialEquipment = new Set([
  'bands',
  'kettlebell',
  'pullup-bar',
  'cardio',
  'barbell',
  'cable',
  'rope',
  'mat',
  'plate',
  'trx',
  'medicine-ball',
  'bosu-ball',
  'wall',
  'support',
  'chair',
  'bench',
  'incline-bench',
]);

function repsFor(e: Exercise, profile: Profile): [number, number] {
  const [lo, hi] = e.range;
  if (!e.weighted || lo === hi) return [lo, hi];
  const mid = Math.round((lo + hi) / 2);
  const muscle = profile.goals.includes('Build muscle');
  const strength = profile.goals.includes('Get stronger');
  if (muscle && !strength) return [mid, hi];
  if (strength && !muscle) return [lo, mid];
  return [lo, hi];
}

export function describeBuiltinPlan(profile: Profile, days: number[], t: Translate = english) {
  const areas = profile.injuries.map(({ area }) => area);
  const goals = profile.goals;
  const lead = goals.includes('Build muscle')
    ? 'Eight weeks of steady strength work, with repetitions towards the upper end of each range to build muscle.'
    : goals.includes('Get stronger')
      ? 'Eight weeks of steady strength work, with lower repetition ranges so you can use slightly heavier weights.'
      : goals.includes('Move without pain')
        ? 'Eight weeks of gentle, controlled strength work that builds support around your joints.'
        : goals.includes('Better balance and mobility')
          ? 'Eight weeks of controlled strength and balance work through comfortable ranges.'
          : 'Eight weeks of simple, full-body strength work you can do at home.';
  const length = t(
    days.length === 1
      ? 'Sessions fit about {minutes} minutes on {days} day a week.'
      : 'Sessions fit about {minutes} minutes on {days} days a week.',
    { minutes: profile.minutes, days: days.length },
  );
  const care = areas.length
    ? t('Exercises that tend to aggravate {areas} are left out.', {
        areas: areas.map((area) => (t(area) === area ? area.toLowerCase() : t(area))).join(t(', ')),
      })
    : '';
  return [t(lead), length, care, t('Start light and build gradually.')].filter(Boolean).join(' ');
}

export function describeBuiltinProgression(sets: PlanExercise['sets'], t: Translate = english) {
  return `${t(
    'Sets build from {start} to {max} over the plan. Once you reach the top of the rep range on every set for two sessions, with controlled movement and spare repetitions, use the smallest weight increase. Never increase weight and sets in the same session.',
    sets,
  )} ${t(
    'Every two weeks, rotate one or two accessory exercises for a similar movement from another workout (for example a different row, press or core exercise) while keeping the main lifts steady, so the plan changes without losing track of progress.',
  )}`;
}

function checkInLabel(areas: string[]) {
  if (areas.length !== 1) return 'Discomfort';
  const area = areas[0];
  return area === 'Lower back'
    ? 'Back comfort'
    : `${checkInShort[area] ?? area} comfort`.slice(0, 40);
}

/** A deterministic, conservative plan from the user's equipment and limitations. Uses no AI. */
export function buildPlan(profile: Profile): Plan {
  const areas = profile.injuries.map((i) => i.area);
  const candidates = matchingExercises(profile);
  const eligible = new Set(candidates.map((exercise) => exercise.id));
  const allowed = (id: string) => eligible.has(id);

  const days = [...new Set(profile.days)].sort((a, b) => a - b);
  const targets = profile.targetMuscles ?? [];
  const count = targets.length
    ? focusExerciseCount(profile.minutes)
    : Math.min(6, Math.max(4, Math.floor((profile.minutes - 5) / 5)));
  const required = coverageExercises(targets, candidates);
  const requiredRotations = Math.max(1, Math.ceil(required.length / count));
  // Four rotations when the eligible catalogue can support them; degrade
  // gracefully for tiny catalogues instead of repeating identical lists.
  const desiredRotations =
    candidates.length <= count
      ? 1
      : candidates.length < count + 3
        ? 2
        : candidates.length < count * 2
          ? 3
          : 4;
  const rotations = Math.max(desiredRotations, requiredRotations);
  if (rotations > MAX_WORKOUTS) {
    throw new Error(
      'Your schedule has too few exercise slots for these muscle targets. Allow more minutes per session or select fewer muscles.',
    );
  }

  const owned = new Set(profile.equipment);
  const previous: string[][] = [];
  const pick = (priority: string[], scheduled: string[]) => {
    const chosen = [...new Set(scheduled.filter(allowed))].slice(0, count);
    while (chosen.length < count) {
      const coveredHere = new Set(chosen.flatMap((id) => catalogExercise(id)?.muscles ?? []));
      const groupsHere = new Set(chosen.map((id) => catalogExercise(id)?.group));
      const patternOf = (id: string) => {
        const exercise = catalogExercise(id);
        return exercise?.pattern ?? exercise?.group ?? id;
      };
      const patternsHere = new Set(chosen.map(patternOf));
      const minorHere = chosen.filter((id) =>
        ['forearm', 'calf', 'hold'].includes(patternOf(id)),
      ).length;
      let best: string | undefined;
      let bestScore = -Infinity;
      candidates.forEach((exercise, catalogIndex) => {
        if (chosen.includes(exercise.id)) return;
        let score = -catalogIndex / 100;
        const priorityIndex = priority.indexOf(exercise.id);
        if (priorityIndex >= 0) score += Math.max(0, 26 - priorityIndex * 2);
        for (const muscle of exercise.muscles) {
          if (targets.includes(muscle)) score += coveredHere.has(muscle) ? 2 : 9;
        }
        const requiredEquipment = exercise.requires?.flat() ?? [];
        const usedSpecial = new Set(
          [...previous.flat(), ...chosen].flatMap(
            (id) => catalogExercise(id)?.requires?.flat() ?? [],
          ),
        );
        if (
          requiredEquipment.some(
            (id) => owned.has(id) && specialEquipment.has(id) && !usedSpecial.has(id),
          )
        )
          score += 24;
        else if (requiredEquipment.some((id) => owned.has(id) && specialEquipment.has(id)))
          score += 12;
        else if (requiredEquipment.some((id) => owned.has(id))) score += 4;
        const repeats = previous.filter((list) => list.includes(exercise.id)).length;
        score -= repeats * 20;
        if (groupsHere.has(exercise.group)) score -= 5;
        if (exercise.id === 'march') score -= 8;
        // Use the expanded catalogue, not just the template anchors:
        // reward a movement pattern this session does not have yet,
        // balanced muscle coverage, and difficulty that fits experience.
        const pattern = exercise.pattern ?? exercise.group;
        score += patternsHere.has(pattern) ? -6 : 5;
        if (['forearm', 'calf', 'hold'].includes(pattern) && minorHere >= 1) score -= 8;
        if (!targets.length) {
          const fresh = exercise.muscles.filter((muscle) => !coveredHere.has(muscle)).length;
          score += Math.min(9, fresh * 3);
        }
        if (exercise.promoted) score += 10;
        const difficultyFit: Record<string, Record<string, number>> = {
          new: { Novice: 4, Beginner: 3, Intermediate: -6 },
          returning: { Novice: 2, Beginner: 4, Intermediate: 0 },
          regular: { Novice: 0, Beginner: 2, Intermediate: 4 },
        };
        if (exercise.difficulty)
          score += difficultyFit[profile.experience]?.[exercise.difficulty] ?? 0;
        if (score > bestScore) {
          bestScore = score;
          best = exercise.id;
        }
      });
      if (!best) break;
      chosen.push(best);
    }
    previous.push(chosen);
    return chosen;
  };
  const lists = Array.from({ length: rotations }, (_, i) =>
    pick(
      templates[i % templates.length],
      required.filter((_, priority) => priority % rotations === i).map((exercise) => exercise.id),
    ),
  ).filter(
    (list, i, all) =>
      list.length > 0 && all.findIndex((other) => other.join(',') === list.join(',')) === i,
  );

  const base = sets[profile.experience];
  const cap = areas.includes('Lower back') ? 2 : 3;
  const setRange = { start: Math.min(base.start, cap), max: Math.min(base.max, cap) };
  const kg =
    profile.maxDumbbellKg && profile.maxDumbbellKg > 0
      ? Math.max(1, Math.round(profile.maxDumbbellKg * 0.25 * 2) / 2)
      : undefined;

  const used = [...new Set(lists.flat())];
  const planExercises: PlanExercise[] = used.map((id) => {
    const e = catalogExercise(id)!;
    let avoid = e.avoid;
    if (id === 'squat' && areas.includes('Knee'))
      avoid = `Use a higher seat so your knees bend less. ${avoid}`;
    if (id === 'row' && areas.includes('Shoulder'))
      avoid = `Use a light weight and a small range. ${avoid}`;
    return {
      id,
      catalogId: id,
      name: e.name,
      demo: isDemoId(id) ? id : undefined,
      group: e.group,
      equipment: e.equipment,
      sets: { ...setRange },
      reps: repsFor(e, profile),
      perSide: e.side,
      weighted: e.weighted,
      startKg:
        e.weighted &&
        profile.equipment.includes('dumbbells') &&
        e.requires?.some((group) => group.includes('dumbbells'))
          ? kg
          : undefined,
      restSec: e.weighted ? 90 : 60,
      cue: e.cue,
      steps: e.steps,
      avoid: avoid.slice(0, 300),
      swap: e.swap,
    };
  });

  const warmup = [
    'March or walk gently for 3 minutes',
    ...(allowed('squat') ? ['6 slow sit-to-stands'] : []),
    ...(allowed('pushup') ? ['6 gentle wall push-ups'] : []),
    ...(allowed('calf') ? ['10 supported calf raises'] : []),
    'Practise your first exercise with no weight',
  ];

  const safety = [
    ...areas.map((a) => injuryNotes[a]).filter((n): n is string => !!n),
    ...areas
      .filter((a) => !injuryNotes[a])
      .map((a) => `${a}: keep ranges small and stop if it hurts.`),
    'This plan is general guidance, not medical advice. Check with a clinician first if you have a recent injury, surgery, pregnancy or a heart condition.',
    'Leave 2–3 good repetitions in reserve on every set.',
    'Stop if you feel sharp, spreading or increasing pain, dizziness or chest discomfort.',
  ];

  return planSchema.parse({
    version: 1,
    source: 'builtin',
    createdAt: Date.now(),
    title: `Your ${WEEKS}-week home strength plan`,
    summary: describeBuiltinPlan(profile, days),
    weeks: WEEKS,
    days,
    minutes: profile.minutes,
    exercises: planExercises,
    workouts: lists.map((ids, i) => ({
      id: String.fromCharCode(65 + i),
      name: `Workout ${String.fromCharCode(65 + i)}`,
      focus: targets.length
        ? muscleNames(
            targets.filter((target) =>
              ids.some((id) => catalogExercise(id)?.muscles.includes(target)),
            ),
          ).slice(0, 120)
        : lists.length === 1
          ? 'Full body'
          : days.length >= 4
            ? [
                'Upper body and core',
                'Lower body and core',
                'Hinge, shoulders and core',
                'Full body variety',
              ][i % 4]
            : `Full body, session ${String.fromCharCode(65 + i)}`,
      exerciseIds: ids,
    })),
    warmup,
    progression: describeBuiltinProgression(setRange),
    safety,
    checkInLabel: checkInLabel(areas),
  });
}
