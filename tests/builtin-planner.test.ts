import { describe, expect, it } from 'vitest';
import { buildPlan } from '../src/lib/builtin-planner';
import { planSchema, type Profile } from '../src/lib/plan';
import { exerciseCatalog, planMuscles } from '../src/lib/exercise-catalog';
import { MUSCLES } from '../src/lib/muscles';

const full = ['dumbbells', 'bench', 'incline-bench', 'chair', 'wall', 'support', 'mat'];
const profile = (over: Partial<Profile> = {}): Profile => ({
  experience: 'new',
  goals: [],
  injuries: [],
  equipment: full,
  days: [5, 1, 3],
  minutes: 30,
  ...over,
});
const ids = (p: Profile) => buildPlan(p).exercises.map((e) => e.id);

describe('buildPlan', () => {
  it('produces valid plans for varied profiles', () => {
    const profiles = [
      profile(),
      profile({
        experience: 'regular',
        days: [1, 2, 4, 5],
        minutes: 60,
        goals: ['Build muscle'],
        maxDumbbellKg: 20,
      }),
      profile({ experience: 'returning', days: [2], minutes: 15, goals: ['Get stronger'] }),
      profile({
        equipment: [],
        injuries: [{ area: 'Knee' }, { area: 'Shoulder' }, { area: 'Wrist / hand' }],
      }),
    ];
    for (const p of profiles) {
      const plan = buildPlan(p);
      expect(planSchema.safeParse(plan).success).toBe(true);
      expect(plan.source).toBe('builtin');
      expect(plan.weeks).toBe(8);
      for (const w of plan.workouts)
        for (const id of w.exerciseIds) expect(plan.exercises.some((e) => e.id === id)).toBe(true);
    }
  });

  it('sorts training days and rotates four varied workouts', () => {
    const plan = buildPlan(profile());
    expect(plan.days).toEqual([1, 3, 5]);
    expect(plan.workouts.map((w) => w.id)).toEqual(['A', 'B', 'C', 'D']);
    for (let i = 0; i < plan.workouts.length; i++)
      for (let j = i + 1; j < plan.workouts.length; j++) {
        const overlap = plan.workouts[i].exerciseIds.filter((id) =>
          plan.workouts[j].exerciseIds.includes(id),
        ).length;
        expect(overlap).toBeLessThanOrEqual(Math.floor(plan.workouts[i].exerciseIds.length / 2));
      }
    expect(plan.progression).toContain('Every two weeks');
  });

  it('scales exercise count with session length', () => {
    const short = buildPlan(profile({ minutes: 20 }));
    const long = buildPlan(profile({ minutes: 60 }));
    expect(short.workouts[0].exerciseIds.length).toBe(4);
    expect(long.workouts[0].exerciseIds.length).toBe(6);
  });

  it('removes exercises that aggravate each injury', () => {
    expect(ids(profile({ injuries: [{ area: 'Knee' }] }))).not.toContain('split');
    expect(ids(profile({ injuries: [{ area: 'Knee' }] }))).toContain('squat');
    const shoulder = ids(profile({ injuries: [{ area: 'Shoulder' }] }));
    expect(shoulder).not.toContain('press');
    expect(shoulder).not.toContain('pushup');
    expect(shoulder).toContain('row');
    const wrist = ids(profile({ injuries: [{ area: 'Wrist / hand' }] }));
    expect(wrist).not.toContain('pushup');
    expect(wrist).not.toContain('bird');
    expect(ids(profile({ injuries: [{ area: 'Hip' }] }))).not.toContain('split');
    const ankle = ids(profile({ injuries: [{ area: 'Ankle / foot' }] }));
    expect(ankle).not.toContain('calf');
    expect(ankle).not.toContain('split');
    expect(ids(profile({ injuries: [{ area: 'Elbow' }] }))).not.toContain('curl');
  });

  it('caps sets for a lower back and labels the check-in', () => {
    const plan = buildPlan(profile({ experience: 'regular', injuries: [{ area: 'Lower back' }] }));
    expect(Math.max(...plan.exercises.map((e) => e.sets.max))).toBe(2);
    expect(plan.checkInLabel).toBe('Back comfort');
    expect(buildPlan(profile({ injuries: [{ area: 'Knee' }] })).checkInLabel).toBe('Knee comfort');
    expect(buildPlan(profile({ injuries: [{ area: 'Knee' }, { area: 'Hip' }] })).checkInLabel).toBe(
      'Discomfort',
    );
    expect(plan.safety.some((s) => s.startsWith('Lower back'))).toBe(true);
  });

  it('only uses equipment the person owns', () => {
    const wall = ids(profile({ equipment: ['wall'] }));
    for (const id of ['press', 'row', 'curl', 'squat']) expect(wall).not.toContain(id);
    // The selected wall actually shows up in the plan.
    expect(
      wall.some((id) =>
        exerciseCatalog
          .find((e) => e.id === id)
          ?.requires?.flat()
          .includes('wall'),
      ),
    ).toBe(true);
    const dumbbellsOnly = ids(profile({ equipment: ['dumbbells'] }));
    for (const id of ['press', 'row', 'curl']) expect(dumbbellsOnly).not.toContain(id);
    const withChair = ids(profile({ equipment: ['dumbbells', 'chair'] }));
    expect(
      withChair.some((id) =>
        exerciseCatalog
          .find((e) => e.id === id)
          ?.requires?.flat()
          .includes('dumbbells'),
      ),
    ).toBe(true);
    // Every scheduled exercise's requirements are satisfied by owned kit.
    for (const equipment of [['wall'], ['dumbbells'], ['dumbbells', 'chair'], []]) {
      const owned = new Set(equipment);
      for (const id of ids(profile({ equipment }))) {
        const exercise = exerciseCatalog.find((e) => e.id === id)!;
        for (const group of exercise.requires ?? [])
          expect(
            group.some((item) => owned.has(item)),
            `${id} needs ${group}`,
          ).toBe(true);
      }
    }
  });

  it('still builds a plan with no equipment', () => {
    const plan = buildPlan(
      profile({ equipment: [], injuries: [{ area: 'Wrist / hand' }, { area: 'Hip' }] }),
    );
    expect(plan.exercises.length).toBeGreaterThanOrEqual(3);
    expect(
      plan.exercises.every((e) => ['Floor', 'None', 'Floor or exercise mat'].includes(e.equipment)),
    ).toBe(true);
  });

  it('suggests a starting weight only when the dumbbell limit is known', () => {
    const none = buildPlan(profile());
    expect(none.exercises.every((e) => e.startKg === undefined)).toBe(true);
    const known = buildPlan(profile({ maxDumbbellKg: 10 }));
    const weighted = known.exercises.filter((e) => e.weighted);
    expect(weighted.length).toBeGreaterThan(0);
    expect(weighted.every((e) => e.startKg === 2.5)).toBe(true);
  });

  it('shifts weighted rep ranges with goals', () => {
    // Same selection across goals; compare one weighted [8,12] exercise.
    const plans = [['Build muscle'], ['Get stronger'], []].map((goals) =>
      buildPlan(profile({ goals })),
    );
    const target = plans[2].exercises.find(
      (e) => e.weighted && e.reps[0] === 8 && e.reps[1] === 12,
    )!;
    expect(target).toBeTruthy();
    const rep = (index: number) => plans[index].exercises.find((e) => e.id === target.id)!.reps;
    expect(rep(0)).toEqual([10, 12]);
    expect(rep(1)).toEqual([8, 10]);
    expect(rep(2)).toEqual([8, 12]);
  });

  it('covers all requested muscles across the scheduled workouts', () => {
    const plan = buildPlan(profile({ targetMuscles: MUSCLES, days: [1], minutes: 15 }));
    expect([...planMuscles(plan)]).toEqual(expect.arrayContaining(MUSCLES));
    expect(plan.workouts.length).toBeGreaterThan(2);
    expect(plan.workouts.every((workout) => workout.exerciseIds.length <= 2)).toBe(true);
  });

  it('picks a supplemental video exercise when it matches the selected equipment and focus', () => {
    const plan = buildPlan(
      profile({ equipment: ['cable', 'rope'], targetMuscles: ['shoulders', 'traps'] }),
    );
    expect(plan.workouts.flatMap((workout) => workout.exerciseIds)).toContain('wc-cable-face-pull');
  });

  it('explains a target without an eligible exercise', () => {
    expect(() => buildPlan(profile({ equipment: [], targetMuscles: ['forearms'] }))).toThrow(
      'Forearms',
    );
    // The expanded catalogue can now cover every muscle even in short sessions.
    const compact = buildPlan(profile({ targetMuscles: MUSCLES, days: [1], minutes: 10 }));
    expect([...planMuscles(compact)]).toEqual(expect.arrayContaining(MUSCLES));
    expect(compact.workouts.length).toBeLessThanOrEqual(7);
  });

  it('actually uses selected bands, kettlebell, pull-up bar and cardio kit', () => {
    const plan = buildPlan(
      profile({
        experience: 'regular',
        equipment: [
          ...full,
          'bands',
          'kettlebell',
          'pullup-bar',
          'cardio',
          'barbell',
          'cable',
          'rope',
        ],
        days: [1, 2, 4, 5],
        minutes: 60,
      }),
    );
    const used = new Set(plan.workouts.flatMap((w) => w.exerciseIds));
    const usesKit = (kit: string) =>
      [...used].some((id) =>
        exerciseCatalog
          .find((e) => e.id === id)
          ?.requires?.flat()
          .includes(kit),
      );
    expect(usesKit('bands')).toBe(true);
    expect(usesKit('kettlebell')).toBe(true);
    expect(usesKit('pullup-bar')).toBe(true);
    expect(usesKit('cardio')).toBe(true);
  });
});
