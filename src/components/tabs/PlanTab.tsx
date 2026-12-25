import { useState } from 'react';
import { useI18n } from '../../lib/i18n';
import { getApiKey, getLocalOpenAiUrl, getProviderModel, getRelayUrl } from '../../lib/api-key';
import { PROVIDER_IDS } from '../../lib/providers';
import { localOpenAiEndpoint } from '../../lib/local-openai';
import { relayEndpoint } from '../../lib/relay-url';
import type { PlanCopy } from '../../lib/ai-planner';
import { ArrowRight, Languages, Plus, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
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
  onCreatePlan: () => void;
  onSavePlan: (plan: Plan) => void;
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
  onCreatePlan,
  onSavePlan,
}: Props) {
  const [translating, setTranslating] = useState(false);
  const [translated, setTranslated] = useState<PlanCopy | null>(null);
  const [translateError, setTranslateError] = useState('');
  const { locale, t } = useI18n();
  const weekStart = addDays(d.startDate, (planWeek - 1) * 7);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
    .map((date) => ({ date, workout: workoutOn(plan, d.startDate, date) }))
    .filter((x): x is { date: string; workout: string } => !!x.workout);
  const half = Math.ceil(plan.weeks / 2);
  const coverage = planMuscles(plan);
  const targets = d.profile?.targetMuscles?.filter((muscle) => coverage.has(muscle)) ?? [];
  const copyTexts = [plan.summary, plan.progression, ...plan.warmup, ...plan.safety];
  const needsTranslation =
    locale === 'zh-CN' && copyTexts.some((text) => /[A-Za-z]{4,}/.test(text) && t(text) === text);
  const runTranslate = async () => {
    const provider =
      (plan.provider && getApiKey(plan.provider) ? plan.provider : undefined) ??
      PROVIDER_IDS.find((id) => getApiKey(id));
    if (!provider) {
      setTranslateError(
        'No AI provider is configured on this device. Configure one in the weekly plan flow, or regenerate with the built-in planner.',
      );
      return;
    }
    setTranslating(true);
    setTranslateError('');
    try {
      const { translatePlanCopy } = await import('../../lib/ai-planner');
      const apiUrl =
        provider === 'relay'
          ? (relayEndpoint(getRelayUrl()) ?? undefined)
          : provider === 'openai-local'
            ? (localOpenAiEndpoint(getLocalOpenAiUrl()) ?? undefined)
            : undefined;
      setTranslated(
        await translatePlanCopy({
          apiKey: getApiKey(provider)!,
          apiUrl,
          provider,
          model: getProviderModel(provider) ?? PROVIDERS[provider].model,
          copy: {
            title: plan.title,
            summary: plan.summary,
            progression: plan.progression,
            warmup: plan.warmup,
            safety: plan.safety,
          },
        }),
      );
    } catch (e) {
      setTranslateError(e instanceof Error ? e.message : 'Translation failed. Try again.');
    } finally {
      setTranslating(false);
    }
  };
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
        <div className="plan-heading-actions">
          <button type="button" className="primary" onClick={onCreatePlan}>
            <Plus size={16} /> {t('Create a new plan')}
          </button>
          {needsTranslation && (
            <button
              type="button"
              className="secondary"
              disabled={translating}
              onClick={() => void runTranslate()}
            >
              <Languages size={16} />{' '}
              {t(translating ? 'Translating…' : 'Translate plan copy to Chinese')}
            </button>
          )}
        </div>
      </div>
      {translateError && (
        <p className="setup-error" role="alert">
          {t(translateError)}
        </p>
      )}
      {translated && (
        <section className="card translate-preview">
          <h3>{t('Translated plan copy preview')}</h3>
          <p>
            <strong>{translated.title}</strong>
          </p>
          <p>{translated.summary}</p>
          <p>{translated.progression}</p>
          <ul className="guidelines">
            {translated.warmup.map((item) => (
              <li key={item}>{item}</li>
            ))}
            {translated.safety.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="small muted">
            {t('Only the wording changes. Exercises, sets and reps stay exactly as they are.')}
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                onSavePlan({ ...plan, ...translated });
                setTranslated(null);
              }}
            >
              {t('Apply translation')}
            </button>
            <button type="button" className="secondary" onClick={() => setTranslated(null)}>
              {t('Cancel')}
            </button>
          </div>
        </section>
      )}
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
