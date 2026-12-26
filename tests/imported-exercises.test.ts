import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_VIDEOS } from '../src/lib/core-videos.generated';
import { exerciseCatalog } from '../src/lib/exercise-catalog';
import {
  CATEGORIES,
  femaleVideoUrl,
  filterImported,
  importedToPlanExercise,
  loadAllImported,
  loadCategory,
  type ImportedExercise,
} from '../src/lib/imported-exercises';
import { MUSCLES } from '../src/lib/muscles';
import { planExerciseSchema, planSchema, type Plan } from '../src/lib/plan';

const makeExercise = (overrides: Partial<ImportedExercise> = {}): ImportedExercise => ({
  id: 'dumbbells-dumbbell-bench-press',
  name: 'Dumbbell Bench Press',
  category: 'Dumbbells',
  equipment: 'Dumbbells',
  muscles: ['chest', 'triceps'],
  difficulty: 'Beginner',
  force: 'Push',
  mechanic: 'Compound',
  videos: {
    front:
      'https://media.musclewiki.com/media/uploads/videos/branded/male-dumbbell-bench-press-front.mp4',
    side: 'https://media.musclewiki.com/media/uploads/videos/branded/male-dumbbell-bench-press-side.mp4',
  },
  instructions: ['Lie on a bench holding dumbbells above your chest.', 'Press up slowly.'],
  ...overrides,
});

const bandRow = makeExercise({
  id: 'band-band-row',
  name: 'Band Row',
  category: 'Band',
  equipment: 'Band',
  muscles: ['back', 'biceps'],
  difficulty: 'Novice',
  force: 'Pull',
});
const wallSit = makeExercise({
  id: 'bodyweight-wall-sit',
  name: 'Wall Sit',
  category: 'Bodyweight',
  equipment: 'Bodyweight',
  muscles: ['quadriceps', 'glutes'],
  difficulty: 'Beginner',
  force: 'Hold',
  mechanic: 'Isolation',
});
const sample = [makeExercise(), bandRow, wallSit];

describe('femaleVideoUrl', () => {
  it('derives the female variant from a male URL', () => {
    expect(
      femaleVideoUrl(
        'https://media.musclewiki.com/media/uploads/videos/branded/male-Band-band-row-front.mp4',
      ),
    ).toBe(
      'https://media.musclewiki.com/media/uploads/videos/branded/female-Band-band-row-front.mp4',
    );
  });

  it('leaves female and unrelated URLs unchanged, and passes null through', () => {
    const female =
      'https://media.musclewiki.com/media/uploads/videos/branded/female-shoulders-stretch-variation-4-front.mp4';
    expect(femaleVideoUrl(female)).toBe(female);
    expect(femaleVideoUrl('https://example.com/video.mp4')).toBe('https://example.com/video.mp4');
    expect(femaleVideoUrl(null)).toBeNull();
    expect(femaleVideoUrl(undefined)).toBeNull();
  });
});

describe('filterImported', () => {
  it('returns everything for an empty filter', () => {
    expect(filterImported(sample)).toHaveLength(3);
    expect(filterImported(sample, { equipmentIds: [] })).toHaveLength(3);
  });

  it('matches query tokens against name, category and muscles', () => {
    expect(filterImported(sample, { query: 'bench press' }).map((e) => e.id)).toEqual([
      'dumbbells-dumbbell-bench-press',
    ]);
    expect(filterImported(sample, { query: 'BACK' }).map((e) => e.id)).toEqual(['band-band-row']);
    expect(filterImported(sample, { query: 'bench row' })).toHaveLength(0);
  });

  it('accepts a category slug or original name', () => {
    expect(filterImported(sample, { category: 'band' }).map((e) => e.id)).toEqual([
      'band-band-row',
    ]);
    expect(filterImported(sample, { category: 'Band' }).map((e) => e.id)).toEqual([
      'band-band-row',
    ]);
    expect(filterImported(sample, { category: 'yoga' })).toHaveLength(0);
  });

  it('keeps Bodyweight visible when equipment is selected', () => {
    expect(filterImported(sample, { equipmentIds: ['dumbbells'] }).map((e) => e.id)).toEqual([
      'dumbbells-dumbbell-bench-press',
      'bodyweight-wall-sit',
    ]);
    expect(filterImported(sample, { equipmentIds: ['bands', 'barbell'] }).map((e) => e.id)).toEqual(
      ['band-band-row', 'bodyweight-wall-sit'],
    );
    // Equipment nobody selected still leaves the bodyweight options.
    expect(filterImported(sample, { equipmentIds: ['kettlebell'] }).map((e) => e.id)).toEqual([
      'bodyweight-wall-sit',
    ]);
  });

  it('filters by muscle, difficulty and force case-insensitively', () => {
    expect(filterImported(sample, { muscle: 'quadriceps' }).map((e) => e.id)).toEqual([
      'bodyweight-wall-sit',
    ]);
    expect(filterImported(sample, { difficulty: 'beginner' })).toHaveLength(2);
    expect(filterImported(sample, { force: 'hold' }).map((e) => e.id)).toEqual([
      'bodyweight-wall-sit',
    ]);
    expect(filterImported(sample, { equipmentIds: ['dumbbells'], force: 'Pull' })).toHaveLength(0);
  });
});

describe('importedToPlanExercise', () => {
  it('produces a plan exercise that passes the plan schema', () => {
    const exercise = importedToPlanExercise(makeExercise());
    expect(planExerciseSchema.parse(exercise)).toEqual(exercise);
    expect(exercise).toMatchObject({
      id: 'dumbbells-dumbbell-bench-press',
      group: '哑铃',
      equipment: 'Dumbbells',
      sets: { start: 2, max: 3 },
      reps: [8, 12],
      restSec: 60,
      cue: 'Lie on a bench holding dumbbells above your chest.',
    });

    const plan: Plan = {
      version: 1,
      source: 'builtin',
      createdAt: 0,
      title: 'Imported test plan',
      summary: '',
      weeks: 8,
      days: [1, 3, 5],
      minutes: 30,
      exercises: [exercise],
      workouts: [{ id: 'A', name: 'A', focus: '', exerciseIds: [exercise.id] }],
      warmup: [],
      progression: '',
      safety: [],
      checkInLabel: '',
    };
    expect(planSchema.parse(plan).exercises[0].id).toBe(exercise.id);
  });

  it('truncates over-long fields to the schema limits', () => {
    const exercise = importedToPlanExercise(
      makeExercise({
        id: 'x'.repeat(90),
        name: 'N'.repeat(120),
        equipment: 'E'.repeat(200),
        instructions: Array.from({ length: 12 }, () => 'S'.repeat(400)),
      }),
      { start: 9, max: 1 },
    );
    expect(exercise.id).toHaveLength(60);
    expect(exercise.name).toHaveLength(80);
    expect(exercise.equipment).toHaveLength(120);
    expect(exercise.cue).toHaveLength(200);
    expect(exercise.steps).toHaveLength(8);
    expect(exercise.steps.every((step) => step.length <= 300)).toBe(true);
    expect(exercise.sets).toEqual({ start: 6, max: 6 });
    expect(planExerciseSchema.parse(exercise)).toEqual(exercise);
  });

  it('falls back to a placeholder step and sensible reps when data is sparse', () => {
    const hold = importedToPlanExercise({ ...wallSit, instructions: [] }, 3);
    expect(hold.sets).toEqual({ start: 3, max: 3 });
    expect(hold.reps).toEqual([20, 40]);
    expect(hold.cue).toBe('');
    expect(hold.steps).toHaveLength(1);
    expect(planExerciseSchema.parse(hold)).toEqual(hold);

    expect(importedToPlanExercise(bandRow).reps).toEqual([8, 12]);
    expect(
      importedToPlanExercise(makeExercise({ mechanic: 'Isolation', force: 'Pull' })).reps,
    ).toEqual([10, 15]);
    expect(importedToPlanExercise(makeExercise({ difficulty: 'Advanced' })).reps).toEqual([6, 10]);
  });
});

describe('category loading', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches a shard once and caches it, and loadAll covers every category', async () => {
    const urls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      urls.push(url);
      return { ok: true, json: async () => [] };
    });
    vi.stubGlobal('fetch', fetchMock);

    await loadCategory('band');
    await loadCategory('band');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(urls[0]).toMatch(/exercise-index\/band\.json$/);

    await expect(loadAllImported()).resolves.toEqual([]);
    // One call for band above plus the remaining categories.
    expect(fetchMock).toHaveBeenCalledTimes(CATEGORIES.length);
  });

  it('rejects an unknown category slug', async () => {
    await expect(loadCategory('nope')).rejects.toThrow('Unknown exercise category: nope');
  });
});

describe('core video mapping', () => {
  it('maps at least 35 core exercises to MuscleWiki mp4s', () => {
    const entries = Object.entries(CORE_VIDEOS);
    expect(entries.length).toBeGreaterThanOrEqual(35);
    const catalogIds = new Set(exerciseCatalog.map((exercise) => exercise.id));
    for (const [coreId, video] of entries) {
      expect(catalogIds.has(coreId), coreId).toBe(true);
      const urls = [video.front, video.side].filter((url) => url !== null);
      expect(urls.length, coreId).toBeGreaterThan(0);
      for (const url of urls)
        // prone-w has no MuscleWiki equivalent; its clip is hotlinked
        // from Rep & Range instead (see CORE_EXTERNAL_VIDEOS).
        expect(url, coreId).toMatch(
          coreId === 'prone-w'
            ? /^https:\/\/repandrange\.com\/video\/movement\/prone-w\.mp4$/
            : /^https:\/\/media\.musclewiki\.com\/.*\.mp4$/,
        );
    }
  });
});

describe('generated exercise index', () => {
  const indexUrl = (file: string) => new URL(`../public/exercise-index/${file}`, import.meta.url);

  it('manifest totals 1,576 exercises across 17 shards that match CATEGORIES', () => {
    const manifest = JSON.parse(readFileSync(indexUrl('manifest.json'), 'utf8')) as {
      total: number;
      categories: { slug: string; name: string; count: number; file: string }[];
    };
    expect(manifest.total).toBe(1576);
    expect(manifest.categories).toHaveLength(17);
    expect(manifest.categories.reduce((sum, category) => sum + category.count, 0)).toBe(1576);
    expect(manifest.categories.map((category) => category.slug)).toEqual(
      CATEGORIES.map((category) => category.slug),
    );

    const ids = new Set<string>();
    for (const category of manifest.categories) {
      expect(existsSync(indexUrl(category.file)), category.file).toBe(true);
      const shard = JSON.parse(readFileSync(indexUrl(category.file), 'utf8')) as ImportedExercise[];
      expect(shard, category.file).toHaveLength(category.count);
      for (const exercise of shard) {
        expect(exercise.id.startsWith(`${category.slug}-`), exercise.id).toBe(true);
        expect(ids.has(exercise.id), exercise.id).toBe(false);
        ids.add(exercise.id);
        expect(exercise.category).toBe(category.name);
        expect(exercise.muscles.every((muscle) => MUSCLES.includes(muscle))).toBe(true);
        expect(exercise.instructions.length).toBeLessThanOrEqual(8);
        expect(exercise.instructions.every((step) => step.length <= 300)).toBe(true);
        for (const url of [exercise.videos.front, exercise.videos.side])
          if (url !== null) expect(url).toMatch(/^https:\/\/media\.musclewiki\.com\/.*\.mp4$/);
      }
    }
    expect(ids.size).toBe(1576);
  });
});
