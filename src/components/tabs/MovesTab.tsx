import { useI18n } from '../../lib/i18n';
import { BookOpen, ChevronRight, Play } from 'lucide-react';
import type { Plan, PlanExercise } from '../../lib/plan';
import { catalogExercise } from '../../lib/exercise-catalog';
import { muscleNames } from '../../lib/muscles';

type Props = {
  plan: Plan;
  filter: string;
  onFilterChange: (filter: string) => void;
  onOpenExercise: (exercise: PlanExercise) => void;
};

export default function MovesTab({ plan, filter, onFilterChange, onOpenExercise }: Props) {
  const { t } = useI18n();
  const groups = ['All', ...new Set(plan.exercises.map((e) => e.group))];
  const active = groups.includes(filter) ? filter : 'All';
  const shown = plan.exercises.filter((e) => active === 'All' || e.group === active);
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
          const video = !!catalog?.videoId;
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
                  {t(e.demo ? 'INTERACTIVE 3D' : video ? 'VIDEO DEMO' : 'STEP-BY-STEP GUIDE')}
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
      <p className="small muted">
        {t(
          'Schematic animations explain movement direction. They are not an assessment of your technique or a substitute for a physiotherapist.',
        )}
      </p>
    </>
  );
}
