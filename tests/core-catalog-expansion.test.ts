import { describe, expect, it } from 'vitest';
import { exerciseCatalog, HANDWRITTEN_COUNT, matchingExercises } from '../src/lib/exercise-catalog';
import { PROMOTED_EXERCISES } from '../src/lib/core-catalog.generated';
import { buildPlan } from '../src/lib/builtin-planner';
import { AI_CATALOGUE_CAP, plannerPrompt, shortlistCandidates } from '../src/lib/ai-planner';
import { coverageExercises } from '../src/lib/exercise-catalog';
import type { Profile } from '../src/lib/plan';

const profile = (over: Partial<Profile> = {}): Profile => ({
  experience: 'returning',
  goals: ['Get stronger'],
  injuries: [],
  equipment: [
    'dumbbells',
    'bench',
    'incline-bench',
    'chair',
    'wall',
    'support',
    'mat',
    'bands',
    'kettlebell',
    'barbell',
    'cable',
    'rope',
    'plate',
    'trx',
    'medicine-ball',
    'bosu-ball',
    'cardio',
    'pullup-bar',
  ],
  days: [1, 3, 5],
  minutes: 40,
  ...over,
});

describe('core catalogue expansion', () => {
  it('promotes the imported library into a 150-220 core catalogue', () => {
    expect(HANDWRITTEN_COUNT).toBe(54);
    expect(PROMOTED_EXERCISES.length).toBeGreaterThanOrEqual(120);
    expect(exerciseCatalog.length).toBeGreaterThanOrEqual(150);
    expect(exerciseCatalog.length).toBeLessThanOrEqual(220);
    expect(new Set(exerciseCatalog.map((e) => e.id)).size).toBe(exerciseCatalog.length);
  });

  it('gives every promoted exercise complete planner parameters', () => {
    for (const exercise of PROMOTED_EXERCISES) {
      expect(exercise.muscles.length, exercise.id).toBeGreaterThan(0);
      expect(exercise.avoidFor.length, exercise.id).toBeGreaterThan(0);
      expect(exercise.difficulty, exercise.id).toBeTruthy();
      expect(exercise.pattern, exercise.id).toBeTruthy();
      expect(exercise.nameZh.length, exercise.id).toBeGreaterThan(0);
      expect(exercise.nameZh, exercise.id).not.toBe(exercise.name);
      expect(exercise.range[1], exercise.id).toBeGreaterThanOrEqual(exercise.range[0]);
      expect(exercise.videos.front || exercise.videos.side, exercise.id).toBeTruthy();
      expect(exercise.instructionsEn.length, exercise.id).toBeGreaterThanOrEqual(1);
      // Non-bodyweight categories must require their kit.
      if (exercise.sourceCategory !== 'Bodyweight')
        expect(exercise.requires?.length, exercise.id).toBeGreaterThan(0);
    }
    const fullZh = PROMOTED_EXERCISES.filter(
      (e) => !/[A-Za-z]/.test(e.nameZh.replace('TRX', '')),
    ).length;
    expect(fullZh / PROMOTED_EXERCISES.length).toBeGreaterThan(0.85);
  });

  it('keeps a per-equipment floor of core exercises', () => {
    const byCategory = new Map<string, number>();
    for (const exercise of PROMOTED_EXERCISES)
      byCategory.set(exercise.sourceCategory, (byCategory.get(exercise.sourceCategory) ?? 0) + 1);
    for (const category of [
      'Bodyweight',
      'Dumbbells',
      'Band',
      'Kettlebells',
      'Barbell',
      'Plate',
      'Cables',
      'TRX',
      'Medicine-Ball',
      'Bosu-Ball',
      'Cardio',
    ])
      expect(byCategory.get(category) ?? 0, category).toBeGreaterThanOrEqual(6);
    expect(byCategory.get('Dumbbells')).toBeGreaterThanOrEqual(25);
    // Gym-only / non-strength categories stay out of the planner core.
    for (const category of [
      'Machine',
      'Smith-Machine',
      'Vitruvian',
      'Yoga',
      'Recovery',
      'Stretches',
    ])
      expect(byCategory.has(category), category).toBe(false);
  });

  it('built-in planner actually selects promoted exercises', () => {
    const plan = buildPlan(profile({ experience: 'returning' }));
    const promotedIds = plan.exercises.filter((e) => e.id.startsWith('mw-')).map((e) => e.id);
    expect(promotedIds.length).toBeGreaterThanOrEqual(4);
    // Four rotations stay meaningfully different.
    expect(plan.workouts.length).toBe(4);
    const all = plan.workouts.flatMap((w) => w.exerciseIds);
    expect(new Set(all).size).toBeGreaterThanOrEqual(16);
  });

  it('injury filtering applies to promoted exercises too', () => {
    const knee = matchingExercises(
      profile({ injuries: [{ area: 'Knee' }], experience: 'regular' }),
    );
    expect(knee.some((e) => e.promoted)).toBe(true);
    expect(knee.every((e) => !e.avoidFor?.includes('Knee'))).toBe(true);
    const shoulder = matchingExercises(
      profile({ injuries: [{ area: 'Shoulder' }], experience: 'regular' }),
    );
    expect(shoulder.every((e) => !e.avoidFor?.includes('Shoulder'))).toBe(true);
    const plan = buildPlan(
      profile({
        experience: 'returning',
        injuries: [{ area: 'Knee' }, { area: 'Lower back' }],
      }),
    );
    for (const exercise of plan.exercises) {
      const catalog = exerciseCatalog.find((e) => e.id === exercise.id);
      expect(catalog?.avoidFor ?? []).not.toContain('Knee');
      expect(catalog?.avoidFor ?? []).not.toContain('Lower back');
    }
  });

  it('equipment filtering keeps promoted kit exercises out when not owned', () => {
    const bodyweightOnly = matchingExercises(
      profile({ equipment: ['chair', 'wall', 'support', 'mat'], experience: 'regular' }),
    );
    expect(
      bodyweightOnly.every(
        (e) =>
          !e.requires?.flat().some((id) => ['dumbbells', 'barbell', 'cable', 'trx'].includes(id)),
      ),
    ).toBe(true);
    const withTrx = matchingExercises(
      profile({ equipment: ['trx', 'mat'], experience: 'regular' }),
    );
    expect(withTrx.some((e) => e.sourceCategory === 'TRX')).toBe(true);
  });

  it('AI prompt catalogue is pre-screened to a cap with coverage kept', () => {
    const p = profile({
      experience: 'returning',
      targetMuscles: ['chest', 'back', 'quadriceps', 'glutes'],
    });
    const candidates = matchingExercises(p);
    expect(candidates.length).toBeGreaterThan(AI_CATALOGUE_CAP);
    const recommended = coverageExercises(p.targetMuscles ?? [], candidates);
    const shortlist = shortlistCandidates(p, candidates, recommended);
    expect(shortlist.length).toBeLessThanOrEqual(AI_CATALOGUE_CAP);
    for (const exercise of recommended)
      expect(shortlist.some((e) => e.id === exercise.id)).toBe(true);
    const prompt = plannerPrompt(p, 'zh-CN');
    expect(prompt).toContain('pre-screened');
    const catalogueSection = prompt.split('Eligible catalogue')[1] ?? '';
    const catalogueLines = catalogueSection.split('\n').filter((line) => line.startsWith('- '));
    expect(catalogueLines.length).toBeLessThanOrEqual(AI_CATALOGUE_CAP);
    expect(catalogueLines.length).toBeGreaterThan(40);
  });
});
