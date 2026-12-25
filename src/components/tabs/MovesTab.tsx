import { useEffect, useState } from 'react';
import { BookOpen, ChevronRight, Play, Plus, Search, X } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import type { Plan, PlanExercise } from '../../lib/plan';
import type { State } from '../../lib/training';
import { catalogExercise } from '../../lib/exercise-catalog';
import { MUSCLE_LABELS, MUSCLES, muscleNames, type Muscle } from '../../lib/muscles';
import {
  CATEGORIES,
  filterImported,
  importedToPlanExercise,
  loadAllImported,
  type ImportedExercise,
} from '../../lib/imported-exercises';
import { builderItem, loadBuilderDraft, saveBuilderDraft } from '../../lib/builder';
import { CORE_VIDEOS } from '../../lib/core-videos.generated';
import { uid } from '../../lib/export';
import VideoPlayer from '../VideoPlayer';

type Props = {
  plan: Plan;
  data: State;
  save: (data: State) => void;
  filter: string;
  onFilterChange: (filter: string) => void;
  onOpenExercise: (exercise: PlanExercise) => void;
  onToast: (message: string) => void;
};

export default function MovesTab({
  plan,
  data: d,
  save,
  filter,
  onFilterChange,
  onOpenExercise,
  onToast,
}: Props) {
  const { t } = useI18n();
  const groups = ['All', ...new Set(plan.exercises.map((e) => e.group))];
  const active = groups.includes(filter) ? filter : 'All';
  const shown = plan.exercises.filter((e) => active === 'All' || e.group === active);

  const [library, setLibrary] = useState<ImportedExercise[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [muscle, setMuscle] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [force, setForce] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const [detail, setDetail] = useState<ImportedExercise | null>(null);
  const [limit, setLimit] = useState(60);

  useEffect(() => {
    loadAllImported()
      .then(setLibrary)
      .catch(() => setLoadError('The exercise library could not be loaded.'));
  }, []);
  useEffect(() => setLimit(60), [query, category, muscle, difficulty, force, onlyMine]);

  const results = library
    ? filterImported(library, {
        query,
        category: category || undefined,
        equipmentIds: onlyMine ? d.profile?.equipment : undefined,
        muscle: (muscle || undefined) as Muscle | undefined,
        difficulty: difficulty || undefined,
        force: force || undefined,
      })
    : [];

  const addToManual = (e: ImportedExercise) => {
    saveBuilderDraft([...loadBuilderDraft(), builderItem(importedToPlanExercise(e), e.muscles)]);
    onToast('Added to your manual workout draft');
  };
  const addToToday = (e: ImportedExercise) => {
    if (!d.draft) return;
    const extra = [
      ...(d.draft.extra ?? []),
      {
        id: uid(),
        name: e.name.slice(0, 80),
        sets: Array.from({ length: 2 }, () => ({ kg: 0, reps: 10, done: false })),
      },
    ].slice(0, 20);
    save({ ...d, draft: { ...d.draft, extra } });
    onToast('Added to today’s extra exercises');
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{t('UNDERSTAND EVERY MOVEMENT')}</div>
          <h1>{t('Your movement lab.')}</h1>
          <p>
            {t('Watch. Rotate. Slow it down. Then move through a range that feels comfortable.')}
          </p>
        </div>
      </div>
      <h2 className="library-heading">{t('In your plan')}</h2>
      {groups.length > 2 && (
        <div className="filter-row">
          {groups.map((x) => (
            <button
              className={active === x ? 'selected' : ''}
              key={x}
              onClick={() => onFilterChange(x)}
            >
              {t(x)}
            </button>
          ))}
        </div>
      )}
      <div className="movement-grid">
        {shown.map((e) => {
          const catalog = catalogExercise(e.catalogId ?? e.demo ?? '');
          const video = !!CORE_VIDEOS[e.catalogId ?? e.id] || !!catalog?.videoId;
          return (
            <button className="movement-card" key={e.id} onClick={() => onOpenExercise(e)}>
              <div className={'movement-art' + (e.demo ? '' : ' movement-art-text')}>
                <span className="big-number">
                  {String(plan.exercises.indexOf(e) + 1).padStart(2, '0')}
                </span>
                {e.demo && e.demo !== 'march' ? (
                  <img
                    className="movement-thumb"
                    src={`${import.meta.env.BASE_URL}thumbs/${e.demo}.jpg`}
                    alt=""
                    loading="lazy"
                    width={720}
                    height={362}
                  />
                ) : (
                  <span className="movement-glyph-text" aria-hidden="true">
                    {t(e.name)}
                  </span>
                )}
                <span className="play-orb">
                  {e.demo || video ? <Play size={19} /> : <BookOpen size={18} />}
                </span>
                <span className="art-tag">
                  {t(video ? 'VIDEO DEMO' : e.demo ? 'INTERACTIVE 3D' : 'STEP-BY-STEP GUIDE')}
                </span>
              </div>
              <div className="movement-card-copy">
                <span className="eyebrow">
                  {catalog?.muscles.length ? muscleNames(catalog.muscles, t) : t(e.group)}
                </span>
                <h3>{t(e.name)}</h3>
                <p>{t(e.cue)}</p>
                <span>
                  {t(e.equipment)}
                  <ChevronRight size={15} />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <h2 className="library-heading">
        {t('Full video library')} {library ? `· ${library.length}` : ''}
      </h2>
      <div className="library-tools">
        <label className="picker-search">
          <Search size={15} />
          <input
            value={query}
            placeholder={t('Search 1576 exercises…')}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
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
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)} aria-label={t('Muscle')}>
          <option value="">{t('All muscles')}</option>
          {MUSCLES.map((m) => (
            <option key={m} value={m}>
              {t(MUSCLE_LABELS[m])}
            </option>
          ))}
        </select>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          aria-label={t('Difficulty')}
        >
          <option value="">{t('All levels')}</option>
          {['Novice', 'Beginner', 'Intermediate', 'Advanced'].map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
        <select value={force} onChange={(e) => setForce(e.target.value)} aria-label={t('Force')}>
          <option value="">{t('Push / pull / hold')}</option>
          {['Push', 'Pull', 'Hold'].map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
        {!!d.profile?.equipment.length && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={onlyMine}
              onChange={(e) => setOnlyMine(e.target.checked)}
            />
            {t('Only my equipment')}
          </label>
        )}
      </div>
      {!library && !loadError && (
        <p className="small muted">{t('Loading the exercise library…')}</p>
      )}
      {loadError && <p className="setup-error">{t(loadError)}</p>}
      {library && (
        <>
          <p className="small muted">
            {results.length} {t('matches')}
          </p>
          <div className="library-grid">
            {results.slice(0, limit).map((e) => (
              <button key={e.id} className="library-card" onClick={() => setDetail(e)}>
                <span className="library-play">
                  <Play size={16} />
                </span>
                <strong>{e.name}</strong>
                <span className="small muted">
                  {t(e.category)} · {muscleNames(e.muscles, t)}
                  {e.difficulty ? ` · ${t(e.difficulty)}` : ''}
                  {e.force ? ` · ${t(e.force)}` : ''}
                  {e.mechanic ? ` · ${t(e.mechanic)}` : ''}
                </span>
              </button>
            ))}
          </div>
          {results.length > limit && (
            <button type="button" className="secondary wide" onClick={() => setLimit(limit + 60)}>
              {t('Show more')}
            </button>
          )}
        </>
      )}
      <p className="small muted">
        {t(
          'Schematic animations explain movement direction. They are not an assessment of your technique or a substitute for a physiotherapist.',
        )}
      </p>

      {detail && (
        <div className="modal-overlay" onClick={() => setDetail(null)}>
          <section
            className="modal movement-modal"
            role="dialog"
            aria-modal="true"
            aria-label={detail.name}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow">
                  {t(detail.category)} · {muscleNames(detail.muscles, t)}
                </span>
                <h2>{detail.name}</h2>
              </div>
              <button
                autoFocus
                className="icon-button"
                aria-label={t('Close movement')}
                onClick={() => setDetail(null)}
              >
                <X />
              </button>
            </div>
            <VideoPlayer
              front={detail.videos.front ?? undefined}
              side={detail.videos.side ?? undefined}
              title={detail.name}
            />
            <div className="exercise-facts">
              {detail.difficulty && <span>{t(detail.difficulty)}</span>}
              {detail.force && <span>{t(detail.force)}</span>}
              {detail.mechanic && <span>{t(detail.mechanic)}</span>}
              <span>{t(detail.equipment)}</span>
            </div>
            {!!detail.instructions.length && (
              <div className="demo-instructions">
                <ol>
                  {detail.instructions.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="primary" onClick={() => addToManual(detail)}>
                <Plus size={15} /> {t('Add to manual workout')}
              </button>
              {d.draft && (
                <button type="button" className="secondary" onClick={() => addToToday(detail)}>
                  <Plus size={15} /> {t('Add to today’s extra exercises')}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
