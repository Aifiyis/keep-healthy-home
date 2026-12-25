import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { MAX_KG } from '../lib/plan';
import { uid } from '../lib/export';
import type { ExtraExercise } from '../lib/training';

type Props = {
  extra: ExtraExercise[];
  onChange: (extra: ExtraExercise[]) => void;
};

/**
 * Movements done outside the plan. They are logged with the same set
 * controls as planned exercises, but the name is free text and weight is
 * always optional (bodyweight, bands and machines do not all log kg).
 */
export default function ExtraExerciseList({ extra, onChange }: Props) {
  const { t } = useI18n();
  const [name, setName] = useState('');

  const update = (id: string, next: ExtraExercise) =>
    onChange(extra.map((item) => (item.id === id ? next : item)));

  const addExercise = () => {
    const trimmed = name.trim().slice(0, 80);
    if (!trimmed || extra.length >= 20) return;
    onChange([...extra, { id: uid(), name: trimmed, sets: [{ kg: 0, reps: 10, done: false }] }]);
    setName('');
  };

  return (
    <section className="extra-exercises" aria-label={t('Extra exercises')}>
      <div className="section-heading">
        <div>
          <div className="eyebrow">{t('OUTSIDE THE PLAN')}</div>
          <h3>{t('Extra exercises')}</h3>
        </div>
      </div>
      {extra.map((item, exerciseIndex) => {
        const done = item.sets.length > 0 && item.sets.every((set) => set.done);
        return (
          <div className={'exercise-row extra-row ' + (done ? 'completed' : '')} key={item.id}>
            <div className="exercise-top extra-top">
              <span className="exercise-number">
                {done ? <Check size={18} /> : `+${exerciseIndex + 1}`}
              </span>
              <label className="exercise-name extra-name">
                <span className="sr-only">{t('Extra exercise name')}</span>
                <input
                  value={item.name}
                  maxLength={80}
                  onChange={(event) =>
                    update(item.id, { ...item, name: event.target.value.slice(0, 80) })
                  }
                />
                <span>
                  {item.sets.length} {t(item.sets.length === 1 ? 'set' : 'sets')} ·{' '}
                  {t('Extra exercise')}
                </span>
              </label>
              <button
                className="text-button danger extra-remove"
                aria-label={t('Remove {exercise}', { exercise: item.name })}
                onClick={() => onChange(extra.filter((entry) => entry.id !== item.id))}
              >
                <Trash2 size={16} /> {t('Remove')}
              </button>
            </div>
            <div className="set-log">
              <div className="set-labels">
                <span>{t('SET')}</span>
                <span>{t('KG')}</span>
                <span>{t('REPS')}</span>
                <span>{t('LOG')}</span>
              </div>
              {item.sets.map((set, setIndex) => (
                <div className="set-line" key={setIndex}>
                  <span>{setIndex + 1}</span>
                  <input
                    aria-label={t('{exercise} set {index} weight', {
                      exercise: item.name,
                      index: setIndex + 1,
                    })}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={MAX_KG}
                    step="0.5"
                    value={set.kg}
                    onChange={(event) =>
                      update(item.id, {
                        ...item,
                        sets: item.sets.map((entry, index) =>
                          index === setIndex
                            ? {
                                ...entry,
                                kg: Math.max(0, Math.min(MAX_KG, Number(event.target.value))),
                              }
                            : entry,
                        ),
                      })
                    }
                  />
                  <input
                    aria-label={t('{exercise} set {index} reps', {
                      exercise: item.name,
                      index: setIndex + 1,
                    })}
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="100"
                    value={set.reps}
                    onChange={(event) =>
                      update(item.id, {
                        ...item,
                        sets: item.sets.map((entry, index) =>
                          index === setIndex
                            ? {
                                ...entry,
                                reps: Math.max(
                                  0,
                                  Math.min(100, Math.floor(Number(event.target.value))),
                                ),
                              }
                            : entry,
                        ),
                      })
                    }
                  />
                  <button
                    className={'check-set ' + (set.done ? 'checked' : '')}
                    aria-label={t(
                      set.done
                        ? 'Unmark {exercise} set {index}'
                        : 'Complete {exercise} set {index}',
                      { exercise: item.name, index: setIndex + 1 },
                    )}
                    disabled={!set.reps}
                    onClick={() =>
                      update(item.id, {
                        ...item,
                        sets: item.sets.map((entry, index) =>
                          index === setIndex ? { ...entry, done: !entry.done } : entry,
                        ),
                      })
                    }
                  >
                    <Check size={19} />
                  </button>
                </div>
              ))}
              <div className="extra-set-actions">
                <button
                  className="text-button"
                  disabled={item.sets.length >= 12}
                  onClick={() =>
                    update(item.id, {
                      ...item,
                      sets: [
                        ...item.sets,
                        {
                          ...(item.sets[item.sets.length - 1] ?? { kg: 0, reps: 10 }),
                          done: false,
                        },
                      ],
                    })
                  }
                >
                  <Plus size={15} /> {t('Add set')}
                </button>
                <button
                  className="text-button"
                  disabled={item.sets.length <= 1}
                  onClick={() => update(item.id, { ...item, sets: item.sets.slice(0, -1) })}
                >
                  {t('Remove last set')}
                </button>
              </div>
            </div>
          </div>
        );
      })}
      <div className="extra-add">
        <label>
          <span className="sr-only">{t('Extra exercise name')}</span>
          <input
            value={name}
            maxLength={80}
            placeholder={t('Exercise name, e.g. Cable fly')}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addExercise();
              }
            }}
          />
        </label>
        <button
          className="secondary"
          disabled={!name.trim() || extra.length >= 20}
          onClick={addExercise}
        >
          <Plus size={16} /> {t('Add extra exercise')}
        </button>
      </div>
      <p className="small muted">
        {t(
          'Log anything you did beyond the plan. Weight is optional; use reps for seconds or minutes when that fits better.',
        )}
      </p>
    </section>
  );
}
