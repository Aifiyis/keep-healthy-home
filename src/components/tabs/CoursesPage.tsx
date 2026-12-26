import { useI18n } from '../../lib/i18n';
import { useState } from 'react';
import { catalogExercise } from '../../lib/exercise-catalog';
import { isDemoId, type PlanExercise } from '../../lib/plan';
import { LogoMark } from '../Logo';
import ExerciseModal from '../modals/ExerciseModal';

const courses = [
  {
    title: 'Home strength foundations',
    description: 'Practise basic lower-body, pushing and core movements over four weeks.',
    equipment: 'Chair and wall',
    sessions: [
      { title: 'Squat and push', ids: ['squat', 'pushup', 'bridge'] },
      { title: 'Hips and core', ids: ['single-leg-calf-raise', 'bridge', 'heel'] },
    ],
  },
  {
    title: 'Core control',
    description: 'Build control around your trunk with two short floor sessions.',
    equipment: 'Floor or exercise mat',
    sessions: [
      { title: 'Bracing and hip extension', ids: ['heel', 'bridge', 'bird'] },
      { title: 'Posterior chain and trunk stability', ids: ['heel-dig-bridge', 'bird', 'heel'] },
    ],
  },
  {
    title: 'Dumbbell foundations',
    description: 'Practise supported pulling and pressing with an adjustable bench.',
    equipment: 'Dumbbells and adjustable bench',
    sessions: [
      { title: 'Press and squat', ids: ['press', 'squat', 'bridge'] },
      { title: 'Pull and curl', ids: ['row', 'curl', 'heel'] },
    ],
  },
];

function openableExercise(id: string): PlanExercise {
  const exercise = catalogExercise(id)!;
  return {
    ...exercise,
    catalogId: id,
    demo: isDemoId(id) ? id : undefined,
    sets: { start: 1, max: 2 },
    reps: exercise.range,
    perSide: exercise.side,
    restSec: exercise.weighted ? 90 : 60,
  };
}

export default function CoursesPage() {
  const { t } = useI18n();
  const [exercise, setExercise] = useState<PlanExercise | null>(null);
  return (
    <main className="courses-page">
      <header className="courses-header">
        <span className="setup-brand">
          <LogoMark size={30} /> KEEP HEALTHY
        </span>
        <a href="#">{t('Back to Keep Healthy')}</a>
      </header>
      <div className="page-heading">
        <div>
          <h1>{t('Training courses')}</h1>
          <p>
            {t('Pick a four-week course. Alternate its two sessions with a rest day in between.')}
          </p>
        </div>
      </div>
      <div className="courses-grid">
        {courses.map((course) => (
          <article className="card course-card" key={course.title}>
            <h2>{t(course.title)}</h2>
            <p>{t(course.description)}</p>
            <p className="small muted">
              {t(course.equipment)} {t('· 2 sessions per week')}
            </p>
            {course.sessions.map((session) => (
              <details key={session.title}>
                <summary>{t(session.title)}</summary>
                <ul>
                  {session.ids.map((id) => {
                    const movement = openableExercise(id);
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setExercise(movement)}
                        >
                          {t(movement.name)} ·{' '}
                          {movement.reps[0] === movement.reps[1]
                            ? movement.reps[0]
                            : movement.reps.join('–')}{' '}
                          {t('reps')}
                          {movement.perSide ? ` ${t('per side')}` : ''}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))}
          </article>
        ))}
      </div>
      <p>
        {t(
          'Start with one set of each movement. Add a second set when you can finish all your reps with control and repetitions to spare.',
        )}
      </p>
      <section className="card course-card">
        <h2>{t('Workout Cool programmes')}</h2>
        <p>
          {t(
            'Browse the official public catalogue. Enrollment and premium courses are managed by Workout Cool.',
          )}
        </p>
        <a href="https://workout.cool/en/programs" target="_blank" rel="noreferrer">
          {t('Browse Workout Cool courses')}
        </a>
      </section>
      {exercise && (
        <ExerciseModal key={exercise.id} exercise={exercise} onClose={() => setExercise(null)} />
      )}
    </main>
  );
}
