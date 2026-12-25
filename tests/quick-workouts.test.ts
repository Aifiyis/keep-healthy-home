import { describe, expect, it } from 'vitest';
import { missingEquipment, quickWorkoutItems, sortQuickWorkouts } from '../src/lib/quick-workouts';
import { QUICK_WORKOUTS } from '../src/lib/quick-workouts.generated';
import { EQUIPMENT } from '../src/lib/plan';
import { CATEGORIES } from '../src/lib/imported-exercises';
import zhCN from '../src/locales/zh-CN';

describe('quick workouts (MuscleWiki ready-made sessions)', () => {
  it('vendors the listed sessions with Chinese titles (116 listed, 1 empty duplicate excluded)', () => {
    expect(QUICK_WORKOUTS).toHaveLength(115);
    expect(new Set(QUICK_WORKOUTS.map((workout) => workout.slug)).size).toBe(QUICK_WORKOUTS.length);
    for (const workout of QUICK_WORKOUTS) {
      expect(workout.title.length, workout.slug).toBeGreaterThan(0);
      expect(workout.titleZh.length, workout.slug).toBeGreaterThan(0);
      expect(['Novice', 'Beginner', 'Intermediate', 'Advanced']).toContain(workout.level);
      expect(['Gain Muscle', 'Get Stronger', 'Lose Body Fat']).toContain(workout.goal);
      expect(workout.exercises.length, workout.slug).toBeGreaterThanOrEqual(1);
      expect(workout.minutes, workout.slug).toBeGreaterThanOrEqual(5);
      expect(workout.minutes, workout.slug).toBeLessThanOrEqual(90);
    }
    const levels = new Set(QUICK_WORKOUTS.map((workout) => workout.level));
    expect(levels.size).toBe(4);
  });

  it('uses only real equipment ids, with bodyweight as the single 自重 id', () => {
    const ids = new Set<string>(EQUIPMENT.map((entry) => entry.id));
    for (const workout of QUICK_WORKOUTS) {
      expect(workout.equipmentIds.length, workout.slug).toBeGreaterThan(0);
      for (const id of workout.equipmentIds)
        expect(ids.has(id), `${workout.slug} ${id}`).toBe(true);
      for (const exercise of workout.exercises)
        expect(ids.has(exercise.equipmentId), `${workout.slug} ${exercise.name}`).toBe(true);
    }
    // Pure bodyweight sessions exist and need nothing bought.
    const bodyweightOnly = QUICK_WORKOUTS.filter(
      (workout) => workout.equipmentIds.length === 1 && workout.equipmentIds[0] === 'bodyweight',
    );
    expect(bodyweightOnly.length).toBeGreaterThanOrEqual(3);
    for (const workout of bodyweightOnly) expect(missingEquipment(workout, [])).toEqual([]);
  });

  it('maps most prescribed exercises to a demonstration video', () => {
    const slots = QUICK_WORKOUTS.flatMap((workout) => workout.exercises);
    const withVideo = slots.filter((exercise) => exercise.video?.front);
    expect(withVideo.length / slots.length).toBeGreaterThanOrEqual(0.8);
    for (const exercise of withVideo)
      expect(exercise.video!.front).toMatch(/^https:\/\/media\.musclewiki\.com\//);
    // Unmapped exercises still carry name, sets/reps and steps (text fallback).
    for (const exercise of slots) {
      expect(exercise.name.length).toBeGreaterThan(0);
      expect(exercise.sets).toBeGreaterThanOrEqual(1);
      expect(exercise.sets).toBeLessThanOrEqual(6);
      expect(exercise.count.length).toBeGreaterThan(0);
      if (exercise.reps) {
        expect(exercise.reps[0]).toBeGreaterThanOrEqual(1);
        expect(exercise.reps[1]).toBeGreaterThanOrEqual(exercise.reps[0]);
      }
    }
  });

  it('sorts sessions the user can already do first and converts to builder items', () => {
    const sorted = sortQuickWorkouts(QUICK_WORKOUTS, ['dumbbells', 'bench']);
    const firstMissing = missingEquipment(sorted[0], ['dumbbells', 'bench']).length;
    const lastMissing = missingEquipment(sorted[sorted.length - 1], ['dumbbells', 'bench']).length;
    expect(firstMissing).toBe(0);
    expect(lastMissing).toBeGreaterThan(0);

    for (const workout of QUICK_WORKOUTS.slice(0, 12)) {
      const items = quickWorkoutItems(workout);
      expect(items).toHaveLength(workout.exercises.length);
      items.forEach((item, index) => {
        expect(item.sets).toBe(workout.exercises[index].sets);
        expect(item.exercise.name.length).toBeGreaterThan(0);
        expect(item.exercise.reps[0]).toBeGreaterThanOrEqual(1);
        expect(item.exercise.steps.length).toBeGreaterThanOrEqual(1);
      });
    }
  });
});

describe('bodyweight terminology is a single concept', () => {
  it('EQUIPMENT has exactly one bodyweight entry labelled Bodyweight/自重', () => {
    const matches = EQUIPMENT.filter(
      (entry) => entry.id === 'bodyweight' || /bodyweight|no equipment/i.test(entry.label),
    );
    expect(matches).toEqual([{ id: 'bodyweight', label: 'Bodyweight' }]);
    expect(new Set(EQUIPMENT.map((entry) => entry.id)).size).toBe(EQUIPMENT.length);
    expect(zhCN['Bodyweight']).toBe('自重');
  });

  it('imported categories map Bodyweight to the same id and 自重 label', () => {
    const matches = CATEGORIES.filter(
      (category) => category.equipmentId === 'bodyweight' || category.name === 'Bodyweight',
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].nameZh).toBe('自重');
  });

  it('Chinese copy has no competing 仅自重/徒手 equipment terms', () => {
    const offenders = Object.entries(zhCN).filter(
      ([, value]) =>
        typeof value === 'string' &&
        (value.includes('仅自重') || (value.includes('徒手') && value !== '徒手深蹲')),
    );
    expect(offenders).toEqual([]);
    expect(zhCN['BW']).toBe('自重');
    expect(zhCN['BODY WEIGHT']).toBe('自重');
  });
});
