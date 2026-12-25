import { describe, expect, it } from 'vitest';
import { buildCsv } from '../src/lib/export';
import { classicPlan } from '../src/lib/plan';
import type { Session } from '../src/lib/training';

describe('buildCsv', () => {
  it('includes planned and extra exercise rows', () => {
    const session: Session = {
      id: 's1',
      date: '2026-12-25',
      type: 'A',
      week: 2,
      startedAt: 1,
      finishedAt: 2,
      sleep: 8,
      backBefore: 0,
      sets: { squat: [{ kg: 0, reps: 10, done: true }] },
      extra: [
        {
          id: 'x1',
          name: 'Cable fly, light',
          sets: [
            { kg: 5, reps: 12, done: true },
            { kg: 5, reps: 10, done: false },
          ],
        },
      ],
    };
    const csv = buildCsv([session], classicPlan());
    expect(csv).toContain('"Sit-to-stand"');
    expect(csv).toContain('"Cable fly, light","1","5","12","Yes"');
    expect(csv).toContain('"Cable fly, light","2","5","10","No"');
  });
});
