import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';
import type { BodyModel } from './MuscleMap';

export const VIDEO_MODEL_KEY = 'hermes-workout:video-model';

export function loadVideoModel(): BodyModel {
  try {
    return localStorage.getItem(VIDEO_MODEL_KEY) === 'female' ? 'female' : 'male';
  } catch {
    return 'male';
  }
}
export function saveVideoModel(model: BodyModel) {
  try {
    localStorage.setItem(VIDEO_MODEL_KEY, model);
  } catch {
    // Preference simply will not persist on this device.
  }
}

/** Female variants follow the same file naming with male- swapped for female-. */
export const femaleVideoUrl = (url: string) => url.replace('/male-', '/female-');

type Props = {
  front?: string;
  side?: string;
  title: string;
  model?: BodyModel;
  onModelChange?: (model: BodyModel) => void;
};

/**
 * Hot-linked demonstration video with front/side and male/female switching.
 * Female files exist for most movements; a missing one falls back to the
 * male file, and a total failure falls back to the written steps below.
 */
export default function VideoPlayer({ front, side, title, model, onModelChange }: Props) {
  const { t } = useI18n();
  const [view, setView] = useState<'front' | 'side'>('front');
  const [ownModel, setOwnModel] = useState<BodyModel>(loadVideoModel);
  const [femaleFailed, setFemaleFailed] = useState(false);
  const [failed, setFailed] = useState(false);
  const activeModel = model ?? ownModel;
  const base = view === 'front' ? (front ?? side) : (side ?? front);

  useEffect(() => {
    setFemaleFailed(false);
    setFailed(false);
  }, [base, activeModel]);

  if (!base || failed)
    return (
      <div className="video-fallback">
        <strong>{t('Step-by-step guide')}</strong>
        <span>{t('The video could not be loaded. Follow the steps below.')}</span>
      </div>
    );

  const src =
    activeModel === 'female' && !femaleFailed && base.includes('/male-')
      ? femaleVideoUrl(base)
      : base;
  const chooseModel = (next: BodyModel) => {
    saveVideoModel(next);
    setOwnModel(next);
    onModelChange?.(next);
  };

  return (
    <div className="video-player">
      <video
        key={src}
        src={src}
        title={title}
        autoPlay
        muted
        loop
        playsInline
        controls
        preload="metadata"
        onError={() => {
          if (activeModel === 'female' && !femaleFailed) setFemaleFailed(true);
          else setFailed(true);
        }}
      />
      <div className="video-controls">
        <div className="segmented" role="group" aria-label={t('Camera view')}>
          <button
            type="button"
            className={view === 'front' ? 'selected' : ''}
            disabled={!front}
            onClick={() => setView('front')}
          >
            {t('Front')}
          </button>
          <button
            type="button"
            className={view === 'side' ? 'selected' : ''}
            disabled={!side}
            onClick={() => setView('side')}
          >
            {t('Side')}
          </button>
        </div>
        <div className="segmented" role="group" aria-label={t('Demonstration model')}>
          <button
            type="button"
            className={activeModel === 'male' ? 'selected' : ''}
            onClick={() => chooseModel('male')}
          >
            {t('Male')}
          </button>
          <button
            type="button"
            className={activeModel === 'female' ? 'selected' : ''}
            onClick={() => chooseModel('female')}
          >
            {t('Female')}
          </button>
        </div>
      </div>
      {activeModel === 'female' && femaleFailed && (
        <p className="small muted">
          {t('No female demonstration for this movement yet; showing the male version.')}
        </p>
      )}
    </div>
  );
}
