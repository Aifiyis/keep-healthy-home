import { describe, expect, it } from 'vitest';
import { exerciseCatalog, matchingExercises } from '../src/lib/exercise-catalog';
import { EQUIPMENT, type Profile } from '../src/lib/plan';
import zhCN from '../src/locales/zh-CN';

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
        expect(zhCN, `${exercise.id}: ${text}`).toHaveProperty(text);
    }
  });

  it('uses every selectable equipment item in at least two exercises', () => {
    for (const { id } of EQUIPMENT) {
      const uses = exerciseCatalog.filter((e) => e.requires?.some((group) => group.includes(id)));
      expect(uses.length, id).toBeGreaterThanOrEqual(2);
    }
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

  it('lets a supported row use a chair or support, not only an incline bench', () => {
    expect(matchingExercises(profile(['dumbbells', 'chair'])).map((e) => e.id)).toContain('row');
    expect(matchingExercises(profile(['dumbbells', 'support'])).map((e) => e.id)).toContain(
      'one-arm-dumbbell-row',
    );
    expect(matchingExercises(profile(['dumbbells'])).map((e) => e.id)).not.toContain('row');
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
