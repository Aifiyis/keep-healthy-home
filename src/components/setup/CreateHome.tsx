import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarCheck,
  Dumbbell,
  Hammer,
  Plus,
  Search,
  Trash2,
  Zap,
} from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import { buildPlan } from '../../lib/builtin-planner';
import {
  builderItem,
  builderMuscleSets,
  builderTotals,
  coreBuilderItem,
  loadBuilderDraft,
  manualPlan,
  saveBuilderDraft,
  templateProfile,
  type BuilderItem,
  type TemplateKind,
} from '../../lib/builder';
import { exerciseCatalog, matchingExercises } from '../../lib/exercise-catalog';
import {
  CATEGORIES,
  filterImported,
  importedToPlanExercise,
  loadAllImported,
  type ImportedExercise,
} from '../../lib/imported-exercises';
import { MUSCLE_LABELS, MUSCLES, muscleNames, type Muscle } from '../../lib/muscles';
import type { Plan, Profile } from '../../lib/plan';
import MuscleMap, { intensityFromSets, type BodyModel } from '../MuscleMap';
import { loadVideoModel, saveVideoModel } from '../VideoPlayer';

type Mode = 'home' | 'today' | 'manual';
type Props = {
  initialProfile?: Profile;
  hasExistingLog: boolean;
  onWeekly: () => void;
  onComplete: (profile: Profile, plan: Plan) => void;
  onQuickStart: (items: BuilderItem[]) => void;
  onKeepClassic?: () => void;
};

const DEFAULT_PROFILE: Profile = {
  experience: 'new',
  goals: ['Get stronger'],
  injuries: [],
  equipment: ['bodyweight', 'chair', 'wall', 'support', 'mat'],
  days: [1, 3, 5],
  minutes: 30,
};

const FOCUS: { id: string; label: string; muscles: Muscle[] }[] = [
  { id: 'full', label: 'Full body', muscles: [] },
  {
    id: 'upper',
    label: 'Upper body',
    muscles: ['chest', 'back', 'shoulders', 'biceps', 'triceps'],
  },
  { id: 'lower', label: 'Lower body', muscles: ['quadriceps', 'glutes', 'hamstrings', 'calves'] },
  { id: 'core', label: 'Core', muscles: ['abdominals', 'obliques'] },
];

function todayItems(profile: Profile, focus: Muscle[], minutes: number): BuilderItem[] {
  const candidates = matchingExercises(profile).filter(
    (e) => !focus.length || e.muscles.some((m) => focus.includes(m)),
  );
  const count = Math.max(3, Math.min(7, Math.round(minutes / 6)));
  const picked: BuilderItem[] = [];
  const covered = new Set<Muscle>();
  const pool = [...candidates].sort(
    (a, b) =>
      b.muscles.filter((m) => focus.includes(m)).length -
      a.muscles.filter((m) => focus.includes(m)).length,
  );
  for (const e of pool) {
    if (picked.length >= count) break;
    if (picked.length > 2 && e.muscles.every((m) => covered.has(m))) continue;
    const item = coreBuilderItem(e.id, profile.experience === 'regular' ? 3 : 2);
    if (item) {
      picked.push(item);
      e.muscles.forEach((m) => covered.add(m));
    }
  }
  return picked;
}

export default function CreateHome({
  initialProfile,
  hasExistingLog,
  onWeekly,
  onComplete,
  onQuickStart,
  onKeepClassic,
}: Props) {
  const { t } = useI18n();
  const profile = initialProfile ?? DEFAULT_PROFILE;
  const [mode, setMode] = useState<Mode>('home');
  const [model, setModel] = useState<BodyModel>(loadVideoModel);
  const [focus, setFocus] = useState(FOCUS[0]);
  const [minutes, setMinutes] = useState(profile.minutes || 30);
  const [today, setToday] = useState<BuilderItem[]>(() =>
    todayItems(profile, [], profile.minutes || 30),
  );
  const [manual, setManual] = useState<BuilderItem[]>(loadBuilderDraft);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState('');
  const [templatePreview, setTemplatePreview] = useState<{ kind: TemplateKind; plan: Plan } | null>(
    null,
  );

  useEffect(() => saveBuilderDraft(manual), [manual]);
  const items = mode === 'manual' ? manual : today;
  const setItems = mode === 'manual' ? setManual : setToday;
  const totals = builderTotals(items);
  const intensity = useMemo(() => intensityFromSets(builderMuscleSets(items)), [items]);

  const regenerateToday = (nextFocus = focus, nextMinutes = minutes) =>
    setToday(todayItems(profile, nextFocus.muscles, nextMinutes));

  const move = (index: number, delta: number) => {
    const next = [...items];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
  };

  const saveManualWeekly = () => {
    try {
      onComplete(profile, manualPlan(manual, profile));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not build your plan.');
    }
  };

  const previewTemplate = (kind: TemplateKind) => {
    try {
      setTemplatePreview({ kind, plan: buildPlan(templateProfile(kind, initialProfile)) });
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not build your plan.');
    }
  };

  return (
    <div className="create-home">
      <div className="create-head">
        <span className="eyebrow">{t('CREATE')}</span>
        <h1>{t('How do you want to train?')}</h1>
        <p className="muted">
          {t('Start from scratch, generate today’s session, or let Keep Healthy plan your week.')}
        </p>
      </div>
      <div className="create-grid">
        <div className="create-cards">
          <article className={`create-card${mode === 'today' ? ' active' : ''}`}>
            <div className="create-card-icon blue">
              <Zap />
            </div>
            <div>
              <span className="eyebrow">{t('QUICK FOCUS')}</span>
              <h2>{t('Generate today’s workout')}</h2>
              <p className="small muted">
                {t('A single session matched to your muscles, equipment and goal.')}
              </p>
              <div className="chip-row">
                {FOCUS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`setup-chip${focus.id === f.id ? ' on' : ''}`}
                    aria-pressed={focus.id === f.id}
                    onClick={() => {
                      setFocus(f);
                      setMode('today');
                      regenerateToday(f);
                    }}
                  >
                    {t(f.label)}
                  </button>
                ))}
                {[20, 30, 45].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`setup-chip${minutes === m ? ' on' : ''}`}
                    aria-pressed={minutes === m}
                    onClick={() => {
                      setMinutes(m);
                      setMode('today');
                      regenerateToday(focus, m);
                    }}
                  >
                    {m} {t('min')}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="primary"
                disabled={!today.length}
                onClick={() => onQuickStart(today)}
              >
                {t('Start today’s workout')} <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setMode('today');
                  regenerateToday();
                }}
              >
                {t('Regenerate')}
              </button>
            </div>
          </article>

          <article className="create-card">
            <div className="create-card-icon rose">
              <CalendarCheck />
            </div>
            <div>
              <span className="eyebrow">
                {t('FULL PLAN')} · {t('RECOMMENDED')}
              </span>
              <h2>{t('Generate a weekly plan')}</h2>
              <p className="small muted">
                {t('A balanced 3–6 day programme with 8-week progression and rotating workouts.')}
              </p>
              <div className="chip-row">
                <button
                  type="button"
                  className="setup-chip"
                  onClick={() => previewTemplate('full-body')}
                >
                  {t('Full body template')}
                </button>
                <button
                  type="button"
                  className="setup-chip"
                  onClick={() => previewTemplate('upper-lower')}
                >
                  {t('Upper / lower template')}
                </button>
                <button
                  type="button"
                  className="setup-chip"
                  onClick={() => previewTemplate('push-pull-legs')}
                >
                  {t('Push / pull / legs template')}
                </button>
              </div>
              {templatePreview && (
                <div className="template-preview">
                  <strong>{t(templatePreview.plan.title)}</strong>
                  <span className="small muted">
                    {templatePreview.plan.workouts.length} {t('rotating workouts')} ·{' '}
                    {templatePreview.plan.exercises.length} {t('exercises')} ·{' '}
                    {templatePreview.plan.days.length} {t('days a week')}
                  </span>
                  <button
                    type="button"
                    className="primary"
                    onClick={() =>
                      onComplete(
                        templateProfile(templatePreview.kind, initialProfile),
                        templatePreview.plan,
                      )
                    }
                  >
                    {t('Use this template')}
                  </button>
                </div>
              )}
              <button type="button" className="primary" onClick={onWeekly}>
                {t('Build my weekly plan')} <ArrowRight size={16} />
              </button>
            </div>
          </article>

          <article className={`create-card${mode === 'manual' ? ' active' : ''}`}>
            <div className="create-card-icon blue">
              <Hammer />
            </div>
            <div>
              <span className="eyebrow">{t('FULL CONTROL')}</span>
              <h2>{t('Create manually')}</h2>
              <p className="small muted">
                {t(
                  'Pick every exercise, set and repetition from the full library. Your draft saves automatically on this device.',
                )}
              </p>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setMode('manual');
                  setPickerOpen(true);
                }}
              >
                {t('Open the workout builder')} <ArrowRight size={16} />
              </button>
              {mode === 'manual' && (
                <>
                  <button
                    type="button"
                    className="secondary"
                    disabled={!manual.length}
                    onClick={() => onQuickStart(manual)}
                  >
                    {t('Train this today')}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={!manual.length}
                    onClick={saveManualWeekly}
                  >
                    {t('Save as weekly plan')}
                  </button>
                </>
              )}
            </div>
          </article>

          {hasExistingLog && onKeepClassic && (
            <button type="button" className="secondary wide" onClick={onKeepClassic}>
              {t('Keep my current programme')}
            </button>
          )}
          {error && (
            <p className="setup-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>

        <aside className="create-preview card">
          <div className="preview-head">
            <h2>{t('Your training, your call.')}</h2>
            <span className="live-badge">● {t('Live preview')}</span>
          </div>
          <div className="preview-model-row">
            <span className="small muted">{t('Live muscle map')}</span>
            <div className="segmented" role="group" aria-label={t('Demonstration model')}>
              {(['male', 'female'] as BodyModel[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={model === m ? 'selected' : ''}
                  onClick={() => {
                    setModel(m);
                    saveVideoModel(m);
                  }}
                >
                  {t(m === 'male' ? 'Male' : 'Female')}
                </button>
              ))}
            </div>
          </div>
          <MuscleMap intensity={intensity} model={model} />
          <p className="small muted muscle-legend">
            <span className="legend-gradient" /> {t('Low to high training volume')}
          </p>
          <h3>{t('Session overview')}</h3>
          <div className="overview-stats">
            <div>
              <strong>{totals.exercises}</strong>
              <span>{t('exercises')}</span>
            </div>
            <div>
              <strong>{totals.sets}</strong>
              <span>{t('sets')}</span>
            </div>
            <div>
              <strong>{totals.minutes}</strong>
              <span>{t('minutes')}</span>
            </div>
          </div>
          <h3>{t('Exercise order')}</h3>
          {items.length ? (
            <ol className="builder-list">
              {items.map((item, index) => (
                <li key={item.key}>
                  <span className="builder-index">{index + 1}</span>
                  <div className="builder-main">
                    <strong>{t(item.exercise.name)}</strong>
                    <span className="small muted">
                      {item.sets} {t('sets')} × {item.exercise.reps.join('–')} {t('reps')} ·{' '}
                      {t(item.exercise.equipment)}
                      {!!item.muscles.length && <> · {muscleNames(item.muscles, t)}</>}
                    </span>
                  </div>
                  <label className="builder-sets">
                    {t('Sets')}
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={item.sets}
                      onChange={(e) => {
                        const sets = Math.max(1, Math.min(6, Number(e.target.value) || 1));
                        setItems(
                          items.map((x, i) =>
                            i === index
                              ? {
                                  ...x,
                                  sets,
                                  exercise: {
                                    ...x.exercise,
                                    sets: { start: sets, max: Math.max(sets, x.exercise.sets.max) },
                                  },
                                }
                              : x,
                          ),
                        );
                      }}
                    />
                  </label>
                  <button type="button" aria-label={t('Move up')} onClick={() => move(index, -1)}>
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" aria-label={t('Move down')} onClick={() => move(index, 1)}>
                    <ArrowDown size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label={t('Remove exercise')}
                    onClick={() => setItems(items.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="small muted">{t('No exercises yet. Add some from the library.')}</p>
          )}
          <button
            type="button"
            className="secondary wide"
            onClick={() => setPickerOpen(!pickerOpen)}
          >
            <Plus size={16} /> {t('Add exercise')}
          </button>
          {pickerOpen && (
            <ExercisePicker
              profile={profile}
              onAdd={(item) => {
                if (mode !== 'manual') setMode('manual');
                setManual((cur) => [...cur, item]);
              }}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

export function ExercisePicker({
  profile,
  onAdd,
}: {
  profile?: Profile;
  onAdd: (item: BuilderItem) => void;
}) {
  const { t } = useI18n();
  const [source, setSource] = useState<'core' | 'library'>('core');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [muscle, setMuscle] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [force, setForce] = useState('');
  const [imported, setImported] = useState<ImportedExercise[] | null>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (source !== 'library' || imported) return;
    loadAllImported()
      .then(setImported)
      .catch(() => setLoadError('The exercise library could not be loaded.'));
  }, [source, imported]);

  const coreShown = exerciseCatalog
    .filter(
      (e) =>
        (!query || e.name.toLowerCase().includes(query.toLowerCase())) &&
        (!muscle || e.muscles.includes(muscle as Muscle)),
    )
    .slice(0, 50);
  const libraryShown = imported
    ? filterImported(imported, {
        query,
        category: category || undefined,
        equipmentIds: profile?.equipment,
        muscle: (muscle || undefined) as Muscle | undefined,
        difficulty: difficulty || undefined,
        force: force || undefined,
      }).slice(0, 50)
    : [];

  return (
    <div className="exercise-picker">
      <div className="segmented" role="group" aria-label={t('Exercise source')}>
        <button
          type="button"
          className={source === 'core' ? 'selected' : ''}
          onClick={() => setSource('core')}
        >
          <Dumbbell size={14} /> {t('Core exercises')}
        </button>
        <button
          type="button"
          className={source === 'library' ? 'selected' : ''}
          onClick={() => setSource('library')}
        >
          {t('Video library (1576)')}
        </button>
      </div>
      <label className="picker-search">
        <Search size={15} />
        <input
          value={query}
          placeholder={t('Search exercises…')}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="picker-filters">
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)} aria-label={t('Muscle')}>
          <option value="">{t('All muscles')}</option>
          {MUSCLES.map((m) => (
            <option key={m} value={m}>
              {t(MUSCLE_LABELS[m])}
            </option>
          ))}
        </select>
        {source === 'library' && (
          <>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label={t('Equipment')}
            >
              <option value="">{t('All equipment')}</option>
              {CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {t(c.name)}
                </option>
              ))}
            </select>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              aria-label={t('Difficulty')}
            >
              <option value="">{t('All levels')}</option>
              {['Novice', 'Beginner', 'Intermediate', 'Advanced'].map((d) => (
                <option key={d} value={d}>
                  {t(d)}
                </option>
              ))}
            </select>
            <select
              value={force}
              onChange={(e) => setForce(e.target.value)}
              aria-label={t('Force')}
            >
              <option value="">{t('Push / pull / hold')}</option>
              {['Push', 'Pull', 'Hold'].map((f) => (
                <option key={f} value={f}>
                  {t(f)}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {source === 'library' && !imported && !loadError && (
        <p className="small muted">{t('Loading the exercise library…')}</p>
      )}
      {loadError && <p className="setup-error">{t(loadError)}</p>}
      <ul className="picker-results">
        {source === 'core'
          ? coreShown.map((e) => (
              <li key={e.id}>
                <div>
                  <strong>{t(e.name)}</strong>
                  <span className="small muted">
                    {muscleNames(e.muscles, t)} · {t(e.equipment)}
                  </span>
                </div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    const item = coreBuilderItem(e.id);
                    if (item) onAdd(item);
                  }}
                >
                  <Plus size={14} /> {t('Add')}
                </button>
              </li>
            ))
          : libraryShown.map((e) => (
              <li key={e.id}>
                <div>
                  <strong>{e.name}</strong>
                  <span className="small muted">
                    {t(e.category)} · {muscleNames(e.muscles, t)}
                    {e.difficulty ? ` · ${t(e.difficulty)}` : ''}
                    {e.force ? ` · ${t(e.force)}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => onAdd(builderItem(importedToPlanExercise(e), e.muscles))}
                >
                  <Plus size={14} /> {t('Add')}
                </button>
              </li>
            ))}
      </ul>
      <p className="small muted">{t('Showing up to 50 matches. Refine the search to see more.')}</p>
    </div>
  );
}
