import { useI18n } from '../../lib/i18n';
import { useState } from 'react';
import { BookOpen, Info, Play, X } from 'lucide-react';
import { catalogExercise } from '../../lib/exercise-catalog';
import { muscleNames } from '../../lib/muscles';
import type { PlanExercise } from '../../lib/plan';
import LazyMovementDemo from '../LazyMovementDemo';
import VideoPlayer from '../VideoPlayer';
import { CORE_VIDEOS } from '../../lib/core-videos.generated';

type Props = { exercise: PlanExercise; onClose: () => void };

export default function ExerciseModal({ exercise, onClose }: Props) {
  const { t } = useI18n();
  const catalog = catalogExercise(exercise.catalogId ?? exercise.demo ?? '');
  const [playVideo, setPlayVideo] = useState(false);
  const coreVideo = exercise.video ?? CORE_VIDEOS[exercise.catalogId ?? exercise.id];
  const [media, setMedia] = useState<'video' | '3d'>(coreVideo ? 'video' : '3d');
  return (
    <div className="modal-overlay" onClick={onClose}>
      <section
        className="modal movement-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t(exercise.name)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">
              {t('MOVEMENT LAB ·')} {t(exercise.group)}
            </span>
            <h2>{t(exercise.name)}</h2>
          </div>
          <button
            autoFocus
            className="icon-button"
            aria-label={t('Close movement')}
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        {coreVideo && exercise.demo && (
          <div className="segmented media-switch" role="group" aria-label={t('Demonstration')}>
            <button
              type="button"
              className={media === 'video' ? 'selected' : ''}
              onClick={() => setMedia('video')}
            >
              {t('Video')}
            </button>
            <button
              type="button"
              className={media === '3d' ? 'selected' : ''}
              onClick={() => setMedia('3d')}
            >
              3D
            </button>
          </div>
        )}
        {coreVideo && media === 'video' ? (
          <VideoPlayer
            front={coreVideo.front ?? undefined}
            side={coreVideo.side ?? undefined}
            title={t(exercise.name)}
          />
        ) : exercise.demo ? (
          <LazyMovementDemo key={exercise.id} exercise={exercise.demo} />
        ) : catalog?.videoId ? (
          <div className="no-demo">
            {playVideo ? (
              <iframe
                className="movement-video"
                title={t(exercise.name)}
                src={`https://www.youtube-nocookie.com/embed/${catalog.videoId}?autoplay=1`}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <button type="button" className="primary" onClick={() => setPlayVideo(true)}>
                <Play size={18} aria-hidden="true" /> {t('Play video')}
              </button>
            )}
            <a
              href={`https://www.youtube.com/watch?v=${catalog.videoId}`}
              target="_blank"
              rel="noreferrer"
            >
              {t('Watch on YouTube')}
            </a>
            <span>{t('Video listed by Workout Cool')}</span>
          </div>
        ) : (
          <div className="no-demo">
            <BookOpen size={28} />
            <strong>{t('Step-by-step guide')}</strong>
            <span>{t('There is no 3D demo for this exercise yet. Follow the steps below.')}</span>
          </div>
        )}
        <div className="exercise-facts">
          <span>
            <b>
              {exercise.sets.start === exercise.sets.max
                ? exercise.sets.start
                : `${exercise.sets.start}–${exercise.sets.max}`}
            </b>{' '}
            {t('sets')}
          </span>
          <span>
            <b>
              {exercise.reps[0] === exercise.reps[1] ? exercise.reps[0] : exercise.reps.join('–')}
            </b>{' '}
            {t('reps')}
            {exercise.perSide ? ` ${t('each side')}` : ''}
          </span>
          <span>
            <b>
              {exercise.restSec}
              {t('s')}
            </b>{' '}
            {t('rest')}
          </span>
          <span>{t(exercise.equipment)}</span>
          {!!catalog?.muscles.length && <span>{muscleNames(catalog.muscles, t)}</span>}
          {catalog?.difficulty && <span>{t(catalog.difficulty)}</span>}
        </div>
        <div className="demo-instructions">
          <p className="movement-cue">{t(exercise.cue)}</p>
          <ol>
            {exercise.steps.map((s) => (
              <li key={s}>{t(s)}</li>
            ))}
          </ol>
          <div className="technique-note">
            <Info size={17} />
            <span>
              {t(exercise.avoid)} {exercise.swap && t(exercise.swap)}
            </span>
          </div>
          {!!catalog?.instructionsEn?.length && (
            <details className="original-instructions">
              <summary>{t('Original English instructions')}</summary>
              <ol>
                {catalog.instructionsEn.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </details>
          )}
          <p className="small muted">
            {t(
              'Schematic guide, not a personalised technique assessment. Stop if pain appears or increases.',
            )}
          </p>
        </div>
      </section>
    </div>
  );
}
