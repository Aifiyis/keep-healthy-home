import { useI18n } from '../../lib/i18n';
import { ArrowRight, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import { addDays, labelDate, weekday, type Session, type State } from '../../lib/training';
import { workoutOn, type Plan, type PlanExercise } from '../../lib/plan';
import { PROVIDERS } from '../../lib/providers';
import { muscleNames } from '../../lib/muscles';
import { planMuscles } from '../../lib/exercise-catalog';
import { describeBuiltinPlan, describeBuiltinProgression } from '../../lib/builtin-planner';
import ExerciseList, { type UpdateSet } from '../ExerciseList';

type Props = {
  plan: Plan;
  data: State;
  draft: Session | null | undefined;
  planWeek: number;
  onPlanWeekChange: (week: number) => void;
  onStartWorkout: (type: string) => void;
  onOpenExercise: (exercise: PlanExercise) => void;
  onUpdateSet: UpdateSet;
};

const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const SOURCE_LABEL: Record<Plan['source'], string> = {
  ai: 'AI-generated plan',
  builtin: 'Built-in plan',
  classic: 'Classic programme',
};

export default function PlanTab({
  plan,
  data: d,
  draft,
  planWeek,
  onPlanWeekChange,
  onStartWorkout,
  onOpenExercise,
  onUpdateSet,
}: Props) {
  const { locale, t } = useI18n();
  const weekStart = addDays(d.startDate, (planWeek - 1) * 7);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
    .map((date) => ({ date, workout: workoutOn(plan, d.startDate, date) }))
    .filter((x): x is { date: string; workout: string } => !!x.workout);
  const half = Math.ceil(plan.weeks / 2);
  const coverage = planMuscles(plan);
  const targets = d.profile?.targetMuscles?.filter((muscle) => coverage.has(muscle)) ?? [];
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            {t(
              plan.provider ? PROVIDERS[plan.provider].label : SOURCE_LABEL[plan.source],
            ).toUpperCase()}{' '}
            · {plan.weeks} {t('WEEKS ·')} {plan.days.length}
            {t('× PER WEEK')}
          </div>
          <h1>{t(plan.title)}</h1>
          <p>
            {locale === 'zh-CN' && plan.source === 'builtin' && d.profile
              ? describeBuiltinPlan(d.profile, plan.days, t)
              : t(plan.summary)}
          </p>
          {!!targets.length && (
            <p className="small">
              {t('Targets covered:')} {muscleNames(targets, t)}
            </p>
          )}
        </div>
      </div>
      <div className="week-picker">
        {Array.from({ length: plan.weeks }, (_, i) => (
          <button
            className={planWeek === i + 1 ? 'selected' : ''}
            onClick={() => onPlanWeekChange(i + 1)}
            key={i}
          >
            <span>{t('WEEK')}</span>
            <strong>{i + 1}</strong>
          </button>
        ))}
      </div>
      <section className="plan-summary">
        <div>
          <span className="eyebrow">
            {labelDate(weekStart, locale)} {t('ONWARDS')}
          </span>
          <h2>
            {t(
              planWeek === 1
                ? 'Learn the movements.'
                : planWeek <= half
                  ? 'Build your foundation.'
                  : 'Grow at your own pace.',
            )}
          </h2>
          <p>
            {t(
              planWeek === 1
                ? 'Start with the lighter set count and finish every set with 3–4 good repetitions still available.'
                : planWeek <= half
                  ? 'Add a set where the plan allows it, if recovery is comfortable. Add repetitions before weight.'
                  : 'Work up to the full set count for each exercise if recovery is good.',
            )}
          </p>
        </div>
        <div className="plan-days">
          {weekDays.map(({ date, workout }) => (
            <span key={date}>
              {t(DAY_NAMES[weekday(date)])} <b>{workout}</b>
            </span>
          ))}
        </div>
      </section>
      <div className="two-columns">
        {plan.workouts.map((workout) => (
          <section className="card workout-plan" key={workout.id}>
            <div className="section-heading">
              <div>
                <span className="eyebrow">{t(workout.focus)}</span>
                <h2>{t(workout.name)}</h2>
              </div>
              <span className="workout-letter">{workout.id}</span>
            </div>
            <ExerciseList
              plan={plan}
              type={workout.id}
              draft={draft}
              planWeek={planWeek}
              onOpenExercise={onOpenExercise}
              onUpdateSet={onUpdateSet}
            />
            <button
              className="secondary wide"
              disabled={!!draft}
              onClick={() => onStartWorkout(workout.id)}
            >
              {t('Start')} {t(workout.name)}
              <ArrowRight size={17} />
            </button>
          </section>
        ))}
      </div>
      <section className="card progression">
        <TrendingUp />
        <div>
          <h3>{t('Earn the next weight.')}</h3>
          <p>
            {locale === 'zh-CN' && plan.source === 'builtin' && plan.exercises[0]
              ? describeBuiltinProgression(plan.exercises[0].sets, t)
              : t(plan.progression)}
          </p>
          <p>
            {t(
              'Calendar weeks are a guide, not a deadline. If recovery is difficult, repeat an earlier week.',
            )}
          </p>
        </div>
      </section>
      {plan.safety.length > 0 && (
        <section className="card progression">
          <ShieldCheck />
          <div>
            <h3>{t('Your safety notes')}</h3>
            <ul className="guidelines">
              {plan.safety.map((note) => (
                <li key={note}>{t(note)}</li>
              ))}
            </ul>
          </div>
        </section>
      )}
      {plan.source === 'ai' && (
        <p className="small muted plan-credit">
          <Sparkles size={13} />{' '}
          {t(
            'Generated from your setup answers. Review it with common sense, and with a professional if you have an injury.',
          )}
        </p>
      )}
    </>
  );
}
