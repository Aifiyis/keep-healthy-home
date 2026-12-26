import { describe, expect, it } from 'vitest';
import {
  builderMuscleSets,
  builderTotals,
  coreBuilderItem,
  manualPlan,
  templateProfile,
} from '../src/lib/builder';
import { buildPlan } from '../src/lib/builtin-planner';
import { intensityFromSets } from '../src/components/MuscleMap';

describe('manual builder', () => {
  it('builds a valid weekly plan dealt across rotating workouts', () => {
    const items = ['press', 'row', 'bridge', 'curl', 'heel', 'bird']
      .map((id) => coreBuilderItem(id)!)
      .filter(Boolean);
    const plan = manualPlan(items, {
      experience: 'new',
      goals: [],
      injuries: [],
      equipment: ['dumbbells', 'bench'],
      days: [1, 3, 5],
      minutes: 30,
    });
    expect(plan.workouts.length).toBe(3);
    expect(plan.exercises.length).toBe(6);
    expect(plan.weeks).toBe(8);
  });

  it('rejects an empty manual plan', () => {
    expect(() => manualPlan([])).toThrow();
  });

  it('totals and muscle intensity reflect sets', () => {
    const items = [coreBuilderItem('press', 3)!, coreBuilderItem('curl', 1)!];
    expect(builderTotals(items).sets).toBe(4);
    const counts = builderMuscleSets(items);
    expect(counts.chest).toBe(3);
    expect(intensityFromSets(counts).chest).toBe(1);
    expect(intensityFromSets(counts).biceps).toBeLessThan(1);
  });

  it('templates produce builtin plans', () => {
    for (const kind of ['full-body', 'upper-lower', 'push-pull-legs'] as const) {
      const plan = buildPlan(templateProfile(kind));
      expect(plan.workouts.length).toBeGreaterThanOrEqual(2);
      expect(plan.exercises.length).toBeGreaterThan(3);
    }
  });
});
