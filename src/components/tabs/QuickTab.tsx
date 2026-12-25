import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Dumbbell, Play } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import { EQUIPMENT, type PlanExercise } from '../../lib/plan';
import type { BuilderItem } from '../../lib/builder';
import { muscleNames } from '../../lib/muscles';
import {
  missingEquipment,
  quickPlanExercise,
  quickWorkoutItems,
  sortQuickWorkouts,
  type QuickExercise,
  type QuickGoal,
  type QuickLevel,
  type QuickWorkout,
} from '../../lib/quick-workouts';
import EquipmentIcon from '../EquipmentIcon';

type Props = {
  profileEquipment: string[];
  onStart: (items: BuilderItem[]) => void;
  onOpenExercise: (exercise: PlanExercise) => void;
};

const GOALS: QuickGoal[] = ['Gain Muscle', 'Get Stronger', 'Lose Body Fat'];
const LEVELS: QuickLevel[] = ['Novice', 'Beginner', 'Intermediate', 'Advanced'];

function equipmentLabel(id: string): string {
  return EQUIPMENT.find((entry) => entry.id === id)?.label ?? id;
}

type ChipOption = { value: string; label: string; iconId?: string };

function ChipRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ChipOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="quick-filter-group">
      <span className="quick-filter-label">{label}</span>
      <div className="filter-row quick-chip-row">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={value === option.value ? 'selected' : ''}
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.iconId && <EquipmentIcon id={option.iconId} size={14} />}
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function QuickTab({ profileEquipment, onStart, onOpenExercise }: Props) {
  const { t, locale } = useI18n();
  const [workouts, setWorkouts] = useState<QuickWorkout[] | null>(null);
  const [equipment, setEquipment] = useState('all');
  const [goal, setGoal] = useState<'all' | QuickGoal>('all');
  const [level, setLevel] = useState<'all' | QuickLevel>('all');
  const [duration, setDuration] = useState<'all' | 'short' | 'long'>('all');
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  // The 116-session catalogue is a generated chunk; load it on first open.
  useEffect(() => {
    let cancelled = false;
    import('../../lib/quick-workouts.generated').then((module) => {
      if (!cancelled) setWorkouts(module.QUICK_WORKOUTS);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const titleOf = (workout: QuickWorkout) =>
    locale === 'zh-CN' && workout.titleZh ? workout.titleZh : workout.title;
  const exerciseName = (item: QuickExercise) =>
    locale === 'zh-CN' && item.nameZh ? item.nameZh : item.name;

  // Sessions the user already has the kit for come first.
  const sorted = workouts ? sortQuickWorkouts(workouts, profileEquipment) : [];
  const presentEquipment = EQUIPMENT.filter((entry) =>
    sorted.some((workout) => workout.equipmentIds.includes(entry.id)),
  );
  const shown = sorted.filter(
    (workout) =>
      (equipment === 'all' || workout.equipmentIds.includes(equipment)) &&
      (goal === 'all' || workout.goal === goal) &&
      (level === 'all' || workout.level === level) &&
      (duration === 'all' ||
        (duration === 'short' ? workout.minutes <= 30 : workout.minutes > 30)) &&
      (!onlyOwned || missingEquipment(workout, profileEquipment).length === 0),
  );
  const selected = sorted.find((workout) => workout.slug === selectedSlug);

  const equipmentTags = (workout: QuickWorkout) => (
    <span className="quick-equipment-tags">
      {workout.equipmentIds.map((id) => (
        <span className="quick-equipment-tag" key={id}>
          <EquipmentIcon id={id} size={14} />
          {t(equipmentLabel(id))}
        </span>
      ))}
    </span>
  );

  const ownershipBadge = (workout: QuickWorkout) => {
    const missing = missingEquipment(workout, profileEquipment);
    return missing.length === 0 ? (
      <span className="quick-badge quick-badge-owned">
        <Check size={13} />
        {t('Equipment ready')}
      </span>
    ) : (
      <span className="quick-badge quick-badge-missing">
        {t('Missing: {equipment}', {
          equipment: missing.map((id) => t(equipmentLabel(id))).join(t(', ')),
        })}
      </span>
    );
  };

  const metaLine = (workout: QuickWorkout) =>
    [
      t(workout.goal),
      t(workout.level),
      t('About {minutes} min', { minutes: workout.minutes }),
      t('{count} exercises', { count: workout.exercises.length }),
    ].join(' · ');

  const schemeLine = (item: QuickExercise) =>
    item.measure === 'duration'
      ? t('{sets} sets × {count} sec', { sets: item.sets, count: item.count })
      : t('{sets} sets × {count} reps', { sets: item.sets, count: item.count });

  if (selected) {
    const workout = selected;
    return (
      <section className="quick-detail">
        <button
          type="button"
          className="secondary quick-back"
          onClick={() => setSelectedSlug(null)}
        >
          <ArrowLeft size={16} />
          {t('Back to list')}
        </button>
        <div className="page-heading quick-detail-heading">
          <div>
            <div className="eyebrow">{t('READY-MADE SESSIONS')}</div>
            <h1>{titleOf(workout)}</h1>
            <p>{metaLine(workout)}</p>
            {workout.description && <p>{workout.description}</p>}
            {workout.muscles.length > 0 && (
              <p className="quick-detail-muscles">{muscleNames(workout.muscles.slice(0, 6), t)}</p>
            )}
          </div>
        </div>
        <div className="quick-detail-tags">
          {equipmentTags(workout)}
          {ownershipBadge(workout)}
        </div>
        <ol className="quick-exercise-list">
          {workout.exercises.map((item, index) => (
            <li key={`${item.slug}-${index}`}>
              <button
                type="button"
                className="quick-exercise-row"
                onClick={() => onOpenExercise(quickPlanExercise(item))}
              >
                <span className="quick-exercise-index">{index + 1}</span>
                {item.video ? (
                  <video
                    className="quick-exercise-thumb"
                    muted
                    playsInline
                    preload="metadata"
                    src={`${item.video.front}#t=0.1`}
                    aria-hidden="true"
                    tabIndex={-1}
                  />
                ) : (
                  <span className="quick-exercise-thumb quick-exercise-thumb-empty">
                    <Dumbbell size={20} />
                  </span>
                )}
                <span className="quick-exercise-copy">
                  <strong>{exerciseName(item)}</strong>
                  <span>{muscleNames(item.muscles.slice(0, 3), t) || t(item.category)}</span>
                </span>
                <span className="quick-exercise-sets">{schemeLine(item)}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="small muted">{t('Source: MuscleWiki workouts')}</p>
        <button
          type="button"
          className="primary wide quick-start"
          onClick={() => onStart(quickWorkoutItems(workout))}
        >
          <Play size={16} />
          {t('Start workout')}
        </button>
      </section>
    );
  }

  const clearFilters = () => {
    setEquipment('all');
    setGoal('all');
    setLevel('all');
    setDuration('all');
    setOnlyOwned(false);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{t('READY-MADE SESSIONS')}</div>
          <h1>{t('Quick workouts')}</h1>
          <p>
            {t(
              'Ready-made MuscleWiki sessions you can open and start right away. Pick one that fits the equipment you have and the time you have today.',
            )}
          </p>
        </div>
      </div>
      <div className="quick-filters">
        <ChipRow
          label={t('Equipment')}
          value={equipment}
          onChange={setEquipment}
          options={[
            { value: 'all', label: t('All') },
            ...presentEquipment.map((entry) => ({
              value: entry.id,
              label: t(entry.label),
              iconId: entry.id,
            })),
          ]}
        />
        <ChipRow
          label={t('Goal')}
          value={goal}
          onChange={(value) => setGoal(value as 'all' | QuickGoal)}
          options={[
            { value: 'all', label: t('All') },
            ...GOALS.map((entry) => ({ value: entry, label: t(entry) })),
          ]}
        />
        <ChipRow
          label={t('Level')}
          value={level}
          onChange={(value) => setLevel(value as 'all' | QuickLevel)}
          options={[
            { value: 'all', label: t('All') },
            ...LEVELS.map((entry) => ({ value: entry, label: t(entry) })),
          ]}
        />
        <ChipRow
          label={t('Duration')}
          value={duration}
          onChange={(value) => setDuration(value as 'all' | 'short' | 'long')}
          options={[
            { value: 'all', label: t('All') },
            { value: 'short', label: t('Within 30 minutes') },
            { value: 'long', label: t('Over 30 minutes') },
          ]}
        />
        <label className="quick-switch">
          <input
            type="checkbox"
            checked={onlyOwned}
            onChange={(event) => setOnlyOwned(event.target.checked)}
          />
          <span className="quick-switch-track" aria-hidden="true">
            <span className="quick-switch-thumb" />
          </span>
          {t('Only equipment I have')}
        </label>
      </div>
      {workouts === null ? (
        <p className="quick-count">{t('Loading workouts…')}</p>
      ) : (
        <>
          <p className="quick-count">{t('{count} workouts', { count: shown.length })}</p>
          {shown.length > 0 ? (
            <div className="quick-grid">
              {shown.map((workout) => (
                <button
                  type="button"
                  key={workout.slug}
                  className="quick-card"
                  onClick={() => {
                    setSelectedSlug(workout.slug);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <span className="quick-card-top">
                    {equipmentTags(workout)}
                    {ownershipBadge(workout)}
                  </span>
                  <strong className="quick-card-title">{titleOf(workout)}</strong>
                  <span className="quick-card-meta">{metaLine(workout)}</span>
                  {workout.muscles.length > 0 && (
                    <span className="quick-card-muscles">
                      {muscleNames(workout.muscles.slice(0, 4), t)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <div className="quick-empty">
              <p>{t('No workouts match these filters.')}</p>
              <button type="button" className="secondary" onClick={clearFilters}>
                {t('Clear filters')}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
