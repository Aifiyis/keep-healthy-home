import { describe, expect, it } from 'vitest';
import { exerciseCatalog, matchingExercises } from '../src/lib/exercise-catalog';
import { EQUIPMENT, planSchema, type Profile } from '../src/lib/plan';
import zhCN from '../src/locales/zh-CN';
import { PROMOTED_NAME_ZH } from '../src/lib/core-catalog.generated';
import { CATEGORIES } from '../src/lib/imported-exercises';
import { CORE_VIDEOS } from '../src/lib/core-videos.generated';
import { catalogExercise } from '../src/lib/exercise-catalog';

const profile = (equipment: string[], experience: Profile['experience'] = 'returning') => ({
  equipment,
  injuries: [],
  experience,
});

describe('exercise catalogue', () => {
  it('has at least 45 unique, fully described exercises', () => {
    expect(exerciseCatalog.length).toBeGreaterThanOrEqual(45);
    expect(new Set(exerciseCatalog.map((e) => e.id)).size).toBe(exerciseCatalog.length);
    for (const exercise of exerciseCatalog) {
      expect(exercise.name.length).toBeGreaterThan(0);
      expect(exercise.cue.length).toBeGreaterThan(0);
      expect(exercise.steps.length).toBeGreaterThanOrEqual(2);
      expect(exercise.avoid.length).toBeGreaterThan(0);
      expect(exercise.range[0]).toBeLessThanOrEqual(exercise.range[1]);
      // Every user-visible catalogue string has a Simplified Chinese entry.
      for (const text of [
        exercise.name,
        exercise.group,
        exercise.equipment,
        exercise.cue,
        exercise.avoid,
        ...exercise.steps,
        ...(exercise.swap ? [exercise.swap] : []),
      ])
        // Promoted exercise names translate via PROMOTED_NAME_ZH (merged in t()).
        expect(
          Object.hasOwn(zhCN, text) || Object.hasOwn(PROMOTED_NAME_ZH, text),
          `${exercise.id}: ${text}`,
        ).toBe(true);
    }
  });

  it('uses every selectable equipment item in at least two exercises', () => {
    // Core-catalogue kit must drive the planner; categories that only exist
    // in the imported video library (bosu ball, TRX, yoga…) are covered by
    // that library instead and filter it / feed the manual builder.
    const importedOnly = new Set(CATEGORIES.map((c) => c.equipmentId));
    for (const { id } of EQUIPMENT) {
      const uses = exerciseCatalog.filter((e) => e.requires?.some((group) => group.includes(id)));
      if (uses.length >= 2) continue;
      expect(importedOnly.has(id), id).toBe(true);
    }
    // Every imported category maps to a selectable equipment option.
    for (const category of CATEGORIES)
      expect(
        EQUIPMENT.some((e) => e.id === category.equipmentId),
        category.slug,
      ).toBe(true);
  });

  it('matches band, kettlebell, pull-up and cardio exercises to selected kit', () => {
    const ids = (equipment: string[]) => matchingExercises(profile(equipment)).map((e) => e.id);
    expect(ids(['bands'])).toEqual(
      expect.arrayContaining(['band-row', 'band-face-pull', 'band-overhead-press']),
    );
    expect(ids(['kettlebell'])).toEqual(
      expect.arrayContaining(['kettlebell-deadlift', 'kettlebell-goblet-squat']),
    );
    expect(ids(['kettlebell'])).not.toContain('kettlebell-swing');
    expect(ids(['pullup-bar', 'chair'])).toEqual(
      expect.arrayContaining(['dead-hang', 'assisted-pull-up']),
    );
    expect(ids(['cardio'])).toEqual(
      expect.arrayContaining(['cardio-machine-intervals', 'steady-cardio-machine']),
    );
  });

  it('keeps the chest-supported row on an incline bench, other rows cover no-bench kit', () => {
    // The supported row's video is chest-down on an incline bench, so it
    // is only offered with one; chair/support users get the one-arm row
    // and the unsupported bent-over row instead.
    expect(matchingExercises(profile(['dumbbells', 'incline-bench'])).map((e) => e.id)).toContain(
      'row',
    );
    expect(matchingExercises(profile(['dumbbells', 'chair'])).map((e) => e.id)).not.toContain(
      'row',
    );
    expect(matchingExercises(profile(['dumbbells', 'support'])).map((e) => e.id)).toContain(
      'one-arm-dumbbell-row',
    );
    expect(matchingExercises(profile(['dumbbells'])).map((e) => e.id)).toContain(
      'dumbbell-bent-over-row',
    );
    expect(matchingExercises(profile(['dumbbells'])).map((e) => e.id)).not.toContain('row');
  });

  it('has no marching-in-place or supported calf raise in the core catalogue', () => {
    const ids = exerciseCatalog.map((e) => e.id);
    expect(ids).not.toContain('march');
    expect(ids).not.toContain('calf');
    // Other calf variants stay.
    expect(ids).toContain('single-leg-calf-raise');
    expect(CORE_VIDEOS.calf).toBeUndefined();
    expect(CORE_VIDEOS.march).toBeUndefined();
    // Plans saved before the removal still parse: exercise data is
    // self-contained and the demo ids stay in the enum.
    const legacy = planSchema.parse({
      version: 1,
      source: 'builtin',
      createdAt: 0,
      title: 'Legacy',
      summary: '',
      weeks: 8,
      days: [1, 3, 5],
      minutes: 20,
      exercises: ['march', 'calf'].map((id) => ({
        id,
        name: id,
        demo: id,
        group: 'Legs',
        equipment: 'None',
        sets: { start: 1, max: 2 },
        reps: [10, 15],
        restSec: 60,
        cue: 'Steady.',
        steps: ['Move slowly.'],
        avoid: 'Avoid pain.',
      })),
      workouts: [{ id: 'A', name: 'Workout A', focus: '', exerciseIds: ['march', 'calf'] }],
      warmup: [],
      progression: '',
      safety: [],
      checkInLabel: 'Discomfort',
    });
    expect(legacy.exercises.map((e) => e.id)).toEqual(['march', 'calf']);
  });

  it('renames the curl to standing and the bird dog to the full movement', () => {
    expect(catalogExercise('curl')?.name).toBe('Standing dumbbell curl');
    expect(zhCN['Standing dumbbell curl']).toBe('站姿弯举');
    expect(catalogExercise('curl')?.steps.join(' ')).not.toMatch(/sit/i);
    expect(catalogExercise('bird')?.name).toBe('Bird dog');
    expect(catalogExercise('bird')?.steps.join(' ')).toMatch(/opposite leg/);
    expect(catalogExercise('bird')?.swap).toMatch(/slide the foot/);
  });

  it('keeps prone W and prone YW as separate exercises with their own videos', () => {
    expect(catalogExercise('prone-w')).toBeTruthy();
    expect(catalogExercise('prone-yw')).toBeTruthy();
    expect(zhCN['Prone Y to W']).toBe('俯卧YW');
    expect(CORE_VIDEOS['prone-w'].front).toBe('https://repandrange.com/video/movement/prone-w.mp4');
    expect(CORE_VIDEOS['prone-w'].side).toBeNull();
    expect(CORE_VIDEOS['prone-yw'].front).toContain('i-into-w');
    expect(CORE_VIDEOS.row.front).toContain('dumbbell-laying-incline-row');
    expect(CORE_VIDEOS['dumbbell-bent-over-row'].front).toContain('dumbbell-row-bilateral');
  });

  it('requires a mat only for plank variants, not all floor work', () => {
    const noMat = matchingExercises(profile([])).map((e) => e.id);
    expect(noMat).toContain('dead-bug');
    expect(noMat).not.toContain('forearm-plank');
    expect(matchingExercises(profile(['mat'])).map((e) => e.id)).toEqual(
      expect.arrayContaining(['forearm-plank', 'side-plank']),
    );
  });
});
