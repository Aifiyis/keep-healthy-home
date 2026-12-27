import { useI18n } from '../../lib/i18n';
import { LogoMark } from '../Logo';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  getApiKey,
  getLocalOpenAiUrl,
  getProviderModel,
  getRelayUrl,
  setApiKey,
  setLocalOpenAiUrl,
  setProviderModel,
  setRelayUrl,
} from '../../lib/api-key';
import { buildPlan, describeBuiltinPlan } from '../../lib/builtin-planner';
import {
  catalogExercise,
  exerciseCatalog,
  matchingExercises,
  planMuscles,
} from '../../lib/exercise-catalog';
import { builderItem, coreToPlanExercise } from '../../lib/builder';
import {
  filterImported,
  importedToPlanExercise,
  loadAllImported,
  type ImportedExercise,
} from '../../lib/imported-exercises';
import { LOCAL_OPENAI_URL_ERROR, localOpenAiEndpoint } from '../../lib/local-openai';
import { RELAY_URL_ERROR, relayEndpoint } from '../../lib/relay-url';
import { muscleNames, type Muscle } from '../../lib/muscles';
import {
  CUSTOM_MODEL,
  PROVIDERS,
  PROVIDER_IDS,
  initialProviderModel,
  modelIdError,
  modelSelectValue,
  providerModels,
  type Provider,
} from '../../lib/providers';
import { releasePhoto, preparePhoto, type Photo } from '../../lib/photos';
import {
  EQUIPMENT,
  GOALS,
  INJURY_AREAS,
  MAX_KG,
  profileSchema,
  workoutExercises,
  type Plan,
  type Profile,
} from '../../lib/plan';
import MusclePicker from './MusclePicker';
import CreateHome from './CreateHome';
import EquipmentIcon from '../EquipmentIcon';
import type { BuilderItem } from '../../lib/builder';
import LanguageSelect from '../LanguageSelect';
import './setup.css';

type Props = {
  initialProfile?: Profile;
  hasExistingLog: boolean;
  onComplete: (profile: Profile, plan: Plan) => void;
  onQuickStart?: (items: BuilderItem[]) => void;
  onKeepClassic?: () => void;
  onCancel?: () => void;
};

const STEPS = ['About you', 'Photos', 'Health', 'Equipment', 'Schedule', 'Plan', 'Review'] as const;
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EXPERIENCE = [
  { id: 'new', label: 'New to training', hint: 'Little or no strength training so far' },
  { id: 'returning', label: 'Returning after a break', hint: 'Trained before, not recently' },
  { id: 'regular', label: 'Train regularly', hint: 'Already exercising most weeks' },
] as const;
const PROGRESS = [
  'Reading your answers…',
  'Choosing exercises that fit your equipment…',
  'Adjusting for your limitations…',
  'Writing coaching steps and safety notes…',
  'Checking the plan fits your schedule…',
];

const numberOrUndefined = (s: string) => (s.trim() === '' ? undefined : Number(s));

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="setup-chip" aria-pressed={on} onClick={onClick}>
      {on && <Check size={14} aria-hidden="true" />}
      {children}
    </button>
  );
}

function PhotoPicker({
  label,
  hint,
  max,
  photos,
  onChange,
  capture,
}: {
  label: string;
  hint: string;
  max: number;
  photos: Photo[];
  onChange: (next: Photo[]) => void;
  capture?: boolean;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputId = useId();
  const latest = useRef(photos);
  latest.current = photos;

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError('');
    const next = [...latest.current];
    const problems: string[] = [];
    for (const file of Array.from(files)) {
      if (next.length >= max) {
        problems.push(t('Only {count} photos can be added.', { count: max }));
        break;
      }
      try {
        next.push(await preparePhoto(file));
      } catch (e) {
        problems.push(e instanceof Error ? e.message : 'That photo could not be read.');
      }
    }
    onChange(next);
    setError(problems.join(' '));
    setBusy(false);
  };

  return (
    <div className="setup-photos">
      <div className="setup-photo-grid">
        {photos.map((p, i) => (
          <figure key={p.preview} className="setup-thumb">
            <img src={p.preview} alt={`${label} ${i + 1}`} />
            <button
              type="button"
              className="setup-thumb-remove"
              aria-label={t('Remove {photo} {index}', { photo: label, index: i + 1 })}
              onClick={() => {
                releasePhoto(p);
                onChange(photos.filter((x) => x !== p));
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </figure>
        ))}
        {photos.length < max && (
          <label htmlFor={inputId} className="setup-add" aria-busy={busy}>
            {busy ? (
              <Loader2 className="setup-spin" aria-hidden="true" />
            ) : (
              <Camera aria-hidden="true" />
            )}
            <span>{t(busy ? 'Resizing…' : 'Add photo')}</span>
            <input
              id={inputId}
              type="file"
              accept="image/*"
              capture={capture ? 'user' : undefined}
              multiple
              disabled={busy}
              onChange={(e) => {
                void add(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>
      <p className="small muted">{hint}</p>
      {error && (
        <p className="setup-error" role="alert">
          {t(error)}
        </p>
      )}
    </div>
  );
}

export default function SetupWizard({
  initialProfile,
  hasExistingLog,
  onComplete,
  onQuickStart,
  onKeepClassic,
  onCancel,
}: Props) {
  const [entry, setEntry] = useState<'home' | 'weekly'>('home');
  const { locale, t } = useI18n();
  const init = initialProfile;
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');

  const [name, setName] = useState(init?.name ?? '');
  const [age, setAge] = useState(init?.age?.toString() ?? '');
  const [sex, setSex] = useState<string>(init?.sex ?? '');
  const [height, setHeight] = useState(init?.heightCm?.toString() ?? '');
  const [weight, setWeight] = useState(init?.weightKg?.toString() ?? '');
  const [experience, setExperience] = useState<Profile['experience'] | ''>(init?.experience ?? '');
  const [goals, setGoals] = useState<string[]>(init?.goals ?? []);

  const [injuries, setInjuries] = useState<Record<string, string>>(
    Object.fromEntries((init?.injuries ?? []).map((i) => [i.area, i.notes ?? ''])),
  );
  const [healthNotes, setHealthNotes] = useState(init?.healthNotes ?? '');

  const [equipment, setEquipment] = useState<string[]>(init?.equipment ?? []);
  const [maxKg, setMaxKg] = useState(init?.maxDumbbellKg?.toString() ?? '');
  const [equipmentNotes, setEquipmentNotes] = useState(init?.equipmentNotes ?? '');

  const [days, setDays] = useState<number[]>(init?.days ?? [1, 3, 5]);
  const [minutes, setMinutes] = useState(init?.minutes ?? 30);
  const [targetMuscles, setTargetMuscles] = useState<Muscle[]>(init?.targetMuscles ?? []);

  const [bodyPhotos, setBodyPhotos] = useState<Photo[]>([]);
  const [equipmentPhotos, setEquipmentPhotos] = useState<Photo[]>([]);

  const [provider, setProvider] = useState<Provider>('anthropic');
  const [model, setModel] = useState<string>(
    () => getProviderModel('anthropic') ?? PROVIDERS.anthropic.model,
  );
  const [customModel, setCustomModel] = useState(
    () =>
      modelSelectValue('anthropic', getProviderModel('anthropic') ?? '') === CUSTOM_MODEL &&
      !!getProviderModel('anthropic'),
  );
  const [localProxyUrl, setLocalProxyUrl] = useState(getLocalOpenAiUrl);
  const [relayUrl, setRelayUrlState] = useState(getRelayUrl);
  const [key, setKey] = useState(() => getApiKey('anthropic') ?? '');
  const [remember, setRemember] = useState(() => !!getApiKey('anthropic'));
  const [showKey, setShowKey] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [replaceLibrary, setReplaceLibrary] = useState<ImportedExercise[]>([]);
  const abort = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // Photos live only in memory: release their object URLs when the wizard goes away.
  const allPhotos = useRef<Photo[]>([]);
  allPhotos.current = [...bodyPhotos, ...equipmentPhotos];
  useEffect(
    () => () => {
      abort.current?.abort();
      allPhotos.current.forEach(releasePhoto);
    },
    [],
  );

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => setProgress((p) => Math.min(p + 1, PROGRESS.length - 1)), 6000);
    return () => clearInterval(t);
  }, [generating]);

  const toggle = <T,>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  const buildProfile = (): { profile?: Profile; error?: string } => {
    const injuryList = INJURY_AREAS.filter((a) => a in injuries).map((area) => ({
      area,
      notes: injuries[area].trim() || undefined,
    }));
    const result = profileSchema.safeParse({
      name: name.trim() || undefined,
      age: numberOrUndefined(age),
      sex: sex || undefined,
      heightCm: numberOrUndefined(height),
      weightKg: numberOrUndefined(weight),
      experience: experience || undefined,
      goals,
      injuries: injuryList,
      healthNotes: healthNotes.trim() || undefined,
      equipment,
      maxDumbbellKg: equipment.includes('dumbbells') ? numberOrUndefined(maxKg) : undefined,
      equipmentNotes: equipmentNotes.trim() || undefined,
      days: [...days].sort((a, b) => a - b),
      minutes,
      targetMuscles,
    });
    return result.success
      ? { profile: result.data }
      : { error: result.error.issues[0]?.message ?? 'Check your answers.' };
  };

  const validate = (s: number): string => {
    if (s === 0) {
      if (!experience) return 'Choose how much training experience you have.';
      if (age && !(Number.isInteger(Number(age)) && Number(age) >= 13 && Number(age) <= 100))
        return 'Age must be a whole number from 13 to 100.';
      if (height && !(Number(height) >= 100 && Number(height) <= 250))
        return 'Height must be between 100 and 250 cm.';
      if (weight && !(Number(weight) >= 30 && Number(weight) <= 300))
        return 'Weight must be between 30 and 300 kg.';
    }
    if (
      s === 3 &&
      equipment.includes('dumbbells') &&
      maxKg &&
      !(Number(maxKg) >= 0 && Number(maxKg) <= MAX_KG)
    )
      return `Heaviest dumbbell must be between 0 and ${MAX_KG} kg.`;
    if (s === 4 && days.length === 0) return 'Pick at least one training day.';
    return '';
  };

  const go = (next: number) => {
    setError('');
    setStep(next);
  };
  const next = () => {
    const problem = validate(step);
    if (problem) return setError(problem);
    go(step + 1);
  };

  const withProfile = (fn: (p: Profile) => void) => {
    const { profile, error: e } = buildProfile();
    if (!profile) return setError(e ?? 'Check your answers.');
    fn(profile);
  };

  const useBuiltin = () =>
    withProfile((profile) => {
      try {
        setPlan(buildPlan(profile));
        go(6);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not build your plan.');
      }
    });

  const chooseProvider = (nextProvider: Provider) => {
    const saved = getApiKey(nextProvider);
    // For the relay this migrates any previously saved model selection into
    // the free-text model ID field; official providers fall back to default.
    const savedModel = initialProviderModel(nextProvider, getProviderModel(nextProvider));
    setProvider(nextProvider);
    setModel(savedModel);
    setCustomModel(
      nextProvider !== 'relay' && modelSelectValue(nextProvider, savedModel) === CUSTOM_MODEL,
    );
    setKey(saved ?? '');
    setRemember(!!saved);
    setShowKey(false);
    setError('');
  };

  const useAi = () => {
    const trimmed = key.trim();
    const modelProblem = modelIdError(provider, model);
    if (modelProblem) return setError(modelProblem);
    if (!trimmed) return setError('Paste the API key for your selected provider.');
    const apiUrl =
      provider === 'openai-local'
        ? localOpenAiEndpoint(localProxyUrl)
        : provider === 'relay'
          ? relayEndpoint(relayUrl)
          : undefined;
    if (provider === 'openai-local' && !apiUrl) return setError(LOCAL_OPENAI_URL_ERROR);
    if (provider === 'relay' && !apiUrl) return setError(RELAY_URL_ERROR);
    withProfile((profile) => {
      setApiKey(provider, remember ? trimmed : null);
      setProviderModel(provider, model.trim());
      if (provider === 'openai-local' && apiUrl) setLocalOpenAiUrl(localProxyUrl);
      if (provider === 'relay' && apiUrl) setRelayUrl(relayUrl);
      const controller = new AbortController();
      abort.current = controller;
      setError('');
      setProgress(0);
      setGenerating(true);
      // Load the AI client only when a model is requested.
      import('../../lib/ai-planner')
        .then(({ generatePlan }) =>
          generatePlan({
            apiKey: trimmed,
            apiUrl,
            provider,
            locale,
            model: model.trim(),
            profile,
            bodyPhotos,
            equipmentPhotos,
            signal: controller.signal,
          }),
        )
        .then((p) => {
          if (controller.signal.aborted) return;
          setPlan(p);
          go(6);
        })
        .catch((e: unknown) => {
          if (controller.signal.aborted) return;
          setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
        })
        .finally(() => {
          if (abort.current === controller) {
            abort.current = null;
            setGenerating(false);
          }
        });
    });
  };

  const cancelGenerate = () => {
    abort.current?.abort();
    setGenerating(false);
    setError('');
  };

  const replaceExercise = (oldId: string, next: Plan['exercises'][number]) => {
    setPlan((cur) => {
      if (!cur) return cur;
      const workouts = cur.workouts.map((w) => ({
        ...w,
        exerciseIds: w.exerciseIds.map((id) => (id === oldId ? next.id : id)),
      }));
      const used = new Set(workouts.flatMap((w) => w.exerciseIds));
      const exercises = [
        ...cur.exercises.filter((e) => e.id !== oldId && used.has(e.id)),
        ...(used.has(next.id) && !cur.exercises.some((e) => e.id === next.id) ? [next] : []),
      ];
      return { ...cur, workouts, exercises };
    });
    setReplacingId(null);
  };
  const openReplace = (id: string) => {
    setReplacingId(replacingId === id ? null : id);
    if (!replaceLibrary.length)
      loadAllImported()
        .then(setReplaceLibrary)
        .catch(() => setReplaceLibrary([]));
  };
  const reviewProfile = step === 6 ? buildProfile().profile : undefined;
  const covered = step === 6 && plan ? planMuscles(plan) : undefined;

  return (
    <div className="setup" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <header className="setup-top">
        <div className="setup-top-inner">
          <span className="setup-brand">
            <LogoMark size={28} />
            <span className="eyebrow">
              {t('KEEP HEALTHY · STEP')} {step + 1} {t('OF')} {STEPS.length}
            </span>
          </span>
          <LanguageSelect />
          {!onCancel && <a href="#courses">{t('Courses')}</a>}
          {onCancel && (
            <button
              type="button"
              className="secondary setup-cancel"
              onClick={onCancel}
              disabled={generating}
            >
              {t('Cancel')}
            </button>
          )}
        </div>
        {entry === 'weekly' && (
          <ol className="setup-progress" aria-label={t('Progress')}>
            {STEPS.map((label, i) => (
              <li
                key={label}
                aria-current={i === step ? 'step' : undefined}
                data-state={i < step ? 'done' : i === step ? 'now' : 'todo'}
              >
                <span className="setup-bar" />
                <span className="setup-step-label">{t(label)}</span>
              </li>
            ))}
          </ol>
        )}
      </header>

      <main className="setup-main setup-main-wide">
        {entry === 'home' ? (
          <CreateHome
            initialProfile={initialProfile}
            hasExistingLog={hasExistingLog}
            onWeekly={() => setEntry('weekly')}
            onComplete={onComplete}
            onQuickStart={(items) => onQuickStart?.(items)}
            onKeepClassic={onKeepClassic}
          />
        ) : (
          <>
            {step === 0 && (
              <section className="setup-section">
                <h1 id="setup-title" ref={heading} tabIndex={-1}>
                  {t("Let's build your plan.")}
                </h1>
                <p className="muted">
                  {t(
                    'A few questions so your programme fits your body, injuries, equipment and schedule. Your answers stay on this device until you request an AI plan.',
                  )}
                </p>
                {hasExistingLog && onKeepClassic && (
                  <div className="card setup-keep">
                    <div>
                      <strong>{t('Already training here?')}</strong>
                      <p className="small muted">
                        {t('Keep your current programme and your logged sessions as they are.')}
                      </p>
                    </div>
                    <button type="button" className="secondary" onClick={onKeepClassic}>
                      {t('Keep my current programme')}
                    </button>
                  </div>
                )}
                <div className="setup-grid">
                  <label className="setup-wide">
                    {t('Name (optional)')}
                    <input
                      value={name}
                      maxLength={60}
                      autoComplete="given-name"
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    {t('Age')}
                    <input
                      inputMode="numeric"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder={t('e.g. 42')}
                    />
                  </label>
                  <label>
                    {t('Sex (optional)')}
                    <select value={sex} onChange={(e) => setSex(e.target.value)}>
                      <option value="">{t('Not set')}</option>
                      <option value="female">{t('Female')}</option>
                      <option value="male">{t('Male')}</option>
                      <option value="other">{t('Other')}</option>
                      <option value="unspecified">{t('Prefer not to say')}</option>
                    </select>
                  </label>
                  <label>
                    {t('Height (cm)')}
                    <input
                      inputMode="decimal"
                      value={height}
                      onChange={(e) => setHeight(e.target.value)}
                      placeholder={t('e.g. 172')}
                    />
                  </label>
                  <label>
                    {t('Weight (kg)')}
                    <input
                      inputMode="decimal"
                      value={weight}
                      onChange={(e) => setWeight(e.target.value)}
                      placeholder={t('e.g. 70')}
                    />
                  </label>
                </div>
                <fieldset className="setup-fieldset">
                  <legend>{t('Your training experience')}</legend>
                  <div className="setup-options">
                    {EXPERIENCE.map((o) => (
                      <label key={o.id} className="setup-option">
                        <input
                          type="radio"
                          name="experience"
                          checked={experience === o.id}
                          onChange={() => setExperience(o.id)}
                        />
                        <span>
                          <strong>{t(o.label)}</strong>
                          <small>{t(o.hint)}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="setup-fieldset">
                  <legend>{t('Goals (pick any)')}</legend>
                  <div className="setup-chips">
                    {GOALS.map((g) => (
                      <Chip
                        key={g}
                        on={goals.includes(g)}
                        onClick={() => setGoals(toggle(goals, g))}
                      >
                        {t(g)}
                      </Chip>
                    ))}
                  </div>
                </fieldset>
              </section>
            )}

            {step === 1 && (
              <section className="setup-section">
                <h2 id="setup-title" ref={heading} tabIndex={-1}>
                  {t('Body photos (optional)')}
                </h2>
                <p className="muted">
                  {t(
                    'Up to three photos (front, side and back work well) give supported models general posture and build context. They are never required.',
                  )}
                </p>
                <PhotoPicker
                  label={t('Body photo')}
                  hint={t(
                    'The app resizes photos on this device and sends them only when you request a plan from a provider that supports images.',
                  )}
                  max={3}
                  photos={bodyPhotos}
                  onChange={setBodyPhotos}
                  capture
                />
              </section>
            )}

            {step === 2 && (
              <section className="setup-section">
                <h2 id="setup-title" ref={heading} tabIndex={-1}>
                  {t('Injuries and limitations')}
                </h2>
                <div className="setup-callout" role="note">
                  <strong>{t('Not medical advice.')}</strong>{' '}
                  {t(
                    'Get clearance from a doctor or physiotherapist before starting if you have a recent injury, surgery, pregnancy or a heart condition.',
                  )}
                </div>
                <fieldset className="setup-fieldset">
                  <legend>{t('Anything that bothers you? (pick any)')}</legend>
                  <div className="setup-chips">
                    {INJURY_AREAS.map((a) => (
                      <Chip
                        key={a}
                        on={a in injuries}
                        onClick={() =>
                          setInjuries((cur) => {
                            const { [a]: removed, ...rest } = cur;
                            return removed === undefined ? { ...cur, [a]: '' } : rest;
                          })
                        }
                      >
                        {t(a)}
                      </Chip>
                    ))}
                  </div>
                </fieldset>
                {INJURY_AREAS.filter((a) => a in injuries).map((a) => (
                  <label key={a}>
                    {a}
                    {t(': what happens, and what makes it worse?')}
                    <textarea
                      maxLength={500}
                      value={injuries[a]}
                      onChange={(e) => setInjuries((cur) => ({ ...cur, [a]: e.target.value }))}
                    />
                  </label>
                ))}
                <label>
                  {t('Anything else we should know about your health')}
                  <textarea
                    maxLength={1000}
                    value={healthNotes}
                    onChange={(e) => setHealthNotes(e.target.value)}
                  />
                </label>
              </section>
            )}

            {step === 3 && (
              <section className="setup-section">
                <h2 id="setup-title" ref={heading} tabIndex={-1}>
                  {t('What do you have at home?')}
                </h2>
                <fieldset className="setup-fieldset">
                  <legend>{t('Equipment checklist')}</legend>
                  <div className="setup-chips">
                    {EQUIPMENT.map((e) => (
                      <Chip
                        key={e.id}
                        on={equipment.includes(e.id)}
                        onClick={() => setEquipment(toggle(equipment, e.id))}
                      >
                        <EquipmentIcon id={e.id} size={16} /> {t(e.label)}
                      </Chip>
                    ))}
                  </div>
                  <p className="small muted">
                    {t(
                      'Floor and bodyweight exercises need nothing, so leave blank if you have none.',
                    )}
                  </p>
                </fieldset>
                {equipment.includes('dumbbells') && (
                  <label className="setup-narrow">
                    {t('Heaviest dumbbell (kg each)')}
                    <input
                      inputMode="decimal"
                      value={maxKg}
                      onChange={(e) => setMaxKg(e.target.value)}
                      placeholder={t('e.g. 12')}
                    />
                  </label>
                )}
                <label>
                  {t('Equipment notes')}
                  <textarea
                    maxLength={500}
                    value={equipmentNotes}
                    onChange={(e) => setEquipmentNotes(e.target.value)}
                    placeholder={t('Adjustable dumbbells up to 20 kg, a sofa instead of a bench…')}
                  />
                </label>
                <div>
                  <h3>{t('Equipment photos (optional)')}</h3>
                  <PhotoPicker
                    label={t('Equipment photo')}
                    hint={t(
                      'Supported models use these for context. Confirm every available item in the equipment checklist.',
                    )}
                    max={4}
                    photos={equipmentPhotos}
                    onChange={setEquipmentPhotos}
                  />
                </div>
              </section>
            )}

            {step === 4 && (
              <section className="setup-section">
                <h2 id="setup-title" ref={heading} tabIndex={-1}>
                  {t('When can you train?')}
                </h2>
                <fieldset className="setup-fieldset">
                  <legend>{t('Training days')}</legend>
                  <div className="setup-chips">
                    {WEEK_ORDER.map((d) => (
                      <Chip key={d} on={days.includes(d)} onClick={() => setDays(toggle(days, d))}>
                        {t(DAY_NAMES[d])}
                      </Chip>
                    ))}
                  </div>
                  <p className="small muted">
                    {t(
                      'Two or three days a week is plenty to start. Leave a rest day between sessions.',
                    )}
                  </p>
                </fieldset>
                <label>
                  {t('Minutes per session:')} <output>{minutes}</output>
                  <input
                    type="range"
                    min={15}
                    max={90}
                    step={5}
                    value={minutes}
                    onChange={(e) => setMinutes(Number(e.target.value))}
                  />
                </label>
                <MusclePicker
                  selected={targetMuscles}
                  onToggle={(muscle) => setTargetMuscles(toggle(targetMuscles, muscle))}
                  profile={{
                    equipment,
                    experience: experience || 'new',
                    injuries: Object.keys(injuries).map((area) => ({ area })),
                  }}
                />
              </section>
            )}

            {step === 5 && (
              <section className="setup-section">
                <h2 id="setup-title" ref={heading} tabIndex={-1}>
                  {t('Build your plan')}
                </h2>
                <div className="setup-plans">
                  <article className="card setup-plan-card">
                    <div className="setup-plan-head">
                      <Sparkles aria-hidden="true" />
                      <h3>{t('Plan with AI')}</h3>
                    </div>
                    <p className="small muted">
                      {t(
                        'Personalised to your schedule, muscle targets, equipment and limitations. Your provider bills your account for requests.',
                      )}
                    </p>
                    <label>
                      {t('Model provider')}
                      <select
                        value={provider}
                        onChange={(e) => chooseProvider(e.target.value as Provider)}
                        disabled={generating}
                      >
                        {PROVIDER_IDS.map((id) => (
                          <option key={id} value={id}>
                            {t(PROVIDERS[id].label)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {provider === 'openai-local' && (
                      <label>
                        {t('API URL')}
                        <input
                          type="url"
                          value={localProxyUrl}
                          onChange={(e) => setLocalProxyUrl(e.target.value)}
                          placeholder="http://127.0.0.1:3000/v1"
                          autoComplete="off"
                          spellCheck={false}
                          maxLength={500}
                          disabled={generating}
                        />
                        <span className="small muted">
                          {t(
                            'Enter the local API base URL or the full Chat Completions URL. Keep Healthy saves the address in this browser.',
                          )}
                        </span>
                      </label>
                    )}
                    {provider === 'relay' && (
                      <label>
                        {t('Relay API URL')}
                        <input
                          type="url"
                          value={relayUrl}
                          onChange={(e) => setRelayUrlState(e.target.value)}
                          placeholder="https://example.com/v1"
                          autoComplete="off"
                          spellCheck={false}
                          maxLength={500}
                          disabled={generating}
                        />
                        <span className="small muted">
                          {t(
                            'Enter the OpenAI-compatible relay base URL or the full Chat Completions URL. The address and key stay in this browser and are never synced.',
                          )}
                        </span>
                      </label>
                    )}
                    {provider === 'relay' ? (
                      <label>
                        {t('Model ID')}
                        <input
                          value={model}
                          onChange={(e) => {
                            setModel(e.target.value);
                            setProviderModel('relay', e.target.value);
                          }}
                          maxLength={160}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={t(
                            'Enter the model ID from your relay provider documentation',
                          )}
                          disabled={generating}
                        />
                        <span className="small muted">
                          {t(
                            'Relay model IDs often differ from official model names. Copy the exact ID your relay provider lists; it is remembered in this browser.',
                          )}
                        </span>
                      </label>
                    ) : (
                      <>
                        <label>
                          {t('Model')}
                          <select
                            value={customModel ? CUSTOM_MODEL : model}
                            onChange={(e) => {
                              const value = e.target.value;
                              if (value === CUSTOM_MODEL) {
                                setCustomModel(true);
                                if (providerModels(provider).includes(model)) setModel('');
                              } else {
                                setCustomModel(false);
                                setModel(value);
                                setProviderModel(provider, value);
                              }
                            }}
                            disabled={generating}
                          >
                            {providerModels(provider).map((id) => (
                              <option key={id} value={id}>
                                {id}
                              </option>
                            ))}
                            <option value={CUSTOM_MODEL}>{t('Custom model…')}</option>
                          </select>
                        </label>
                        {customModel && (
                          <label>
                            {t('Custom model ID')}
                            <input
                              value={model}
                              onChange={(e) => setModel(e.target.value)}
                              maxLength={160}
                              spellCheck={false}
                              placeholder={t('Enter the model ID your provider uses')}
                              disabled={generating}
                            />
                          </label>
                        )}
                      </>
                    )}
                    <label>
                      {t('API key')}
                      <span className="setup-key">
                        <input
                          type={showKey ? 'text' : 'password'}
                          value={key}
                          onChange={(e) => setKey(e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={t(
                            provider === 'openai-local'
                              ? 'Paste the key configured in your proxy'
                              : provider === 'relay'
                                ? 'Paste the relay API key'
                                : 'Paste your API key',
                          )}
                          disabled={generating}
                        />
                        <button
                          type="button"
                          className="secondary"
                          aria-label={t(showKey ? 'Hide API key' : 'Show API key')}
                          aria-pressed={showKey}
                          onClick={() => setShowKey(!showKey)}
                        >
                          {showKey ? (
                            <EyeOff size={16} aria-hidden="true" />
                          ) : (
                            <Eye size={16} aria-hidden="true" />
                          )}
                        </button>
                      </span>
                    </label>
                    {PROVIDERS[provider].keys && (
                      <a
                        href={PROVIDERS[provider].keys}
                        target="_blank"
                        rel="noreferrer"
                        className="small"
                      >
                        {t('Get a key from')} {t(PROVIDERS[provider].label)}
                      </a>
                    )}
                    <p className="small muted">
                      {t(
                        'Your key is kept only in this browser on this device. It is never saved on our server or synced with your training data to other devices, so you will need to enter it again on a new device.',
                      )}{' '}
                      {t(
                        provider === 'anthropic'
                          ? 'When generating a plan, your browser sends the key directly to Anthropic.'
                          : provider === 'relay'
                            ? 'When generating a plan, our server forwards the key with the request to the relay address you entered; it is not stored or logged.'
                            : 'When generating a plan, our server forwards the key with the request to the selected provider; it is not stored or logged.',
                      )}{' '}
                      {t("Do not save your key on someone else's device.")}
                    </p>
                    <label className="setup-check">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        disabled={generating}
                      />
                      {t('Remember on this device')}
                    </label>
                    <details className="setup-disclosure">
                      <summary>{t('What gets sent')}</summary>
                      <p className="small muted">
                        {t('Your setup details go to')} {t(PROVIDERS[provider].label)}{' '}
                        {t('using your key.')}{' '}
                        {t(
                          PROVIDERS[provider].photos
                            ? 'This provider receives any photos you added.'
                            : 'This provider receives text only.',
                        )}{' '}
                        {t(
                          provider === 'anthropic'
                            ? 'The browser makes the request directly.'
                            : 'Keep Healthy forwards the request through its API relay.',
                        )}{' '}
                        {t('Remembered keys are stored in this browser, outside training backups.')}
                      </p>
                    </details>
                    {generating ? (
                      <div className="setup-loading">
                        <p aria-live="polite">
                          <Loader2 className="setup-spin" aria-hidden="true" />{' '}
                          {t(PROGRESS[progress])}
                        </p>
                        <p className="small muted">{t('This can take a minute or two.')}</p>
                        <button type="button" className="secondary" onClick={cancelGenerate}>
                          {t('Cancel')}
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="primary" onClick={useAi}>
                        {t('Generate AI plan')}
                        <Sparkles size={16} aria-hidden="true" />
                      </button>
                    )}
                  </article>
                  <article className="card setup-plan-card">
                    <h3>{t('Use the built-in planner (no AI setup needed)')}</h3>
                    <p className="small muted">
                      {t(
                        'Works offline and uses no account. Picks proven beginner exercises for your equipment and limitations. Photos are not used.',
                      )}
                    </p>
                    <button
                      type="button"
                      className="secondary"
                      onClick={useBuiltin}
                      disabled={generating}
                    >
                      {t('Use the built-in planner (no AI setup needed)')}
                    </button>
                  </article>
                </div>
              </section>
            )}

            {step === 6 && plan && (
              <section className="setup-section">
                <span className="eyebrow">
                  {t(plan.provider ? PROVIDERS[plan.provider].label : 'Built-in planner')}
                </span>
                <h2 id="setup-title" ref={heading} tabIndex={-1}>
                  {t(plan.title)}
                </h2>
                <p>
                  {locale === 'zh-CN' && plan.source === 'builtin' && reviewProfile
                    ? describeBuiltinPlan(reviewProfile, plan.days, t)
                    : t(plan.summary)}
                </p>
                <p className="small muted">
                  {plan.weeks} {t('weeks ·')} {plan.days.map((d) => t(DAY_NAMES[d])).join(t(', '))}{' '}
                  {t('· about')} {plan.minutes} {t('minutes')}
                </p>
                {!!targetMuscles.length && (
                  <p className="small">
                    {t('Targets covered:')}{' '}
                    {muscleNames(
                      targetMuscles.filter((muscle) => covered?.has(muscle)),
                      t,
                    )}
                  </p>
                )}
                <p className="small">
                  {t('Muscles covered:')} {covered ? muscleNames([...covered], t) : ''}
                </p>
                <p className="small">
                  {t('Equipment used:')}{' '}
                  {[...new Set(plan.exercises.map((e) => t(e.equipment)))].join(t(', '))}
                </p>
                {plan.workouts.map((w) => (
                  <article key={w.id} className="card setup-workout">
                    <h3>{t(w.name)}</h3>
                    {w.focus && <p className="small muted">{t(w.focus)}</p>}
                    <ul>
                      {workoutExercises(plan, w).map((e) => (
                        <li key={e.id}>
                          {t(e.name)}
                          <span className="small muted">
                            {' '}
                            · {e.sets.start}–{e.sets.max} ×{' '}
                            {e.reps[0] === e.reps[1] ? e.reps[0] : `${e.reps[0]}–${e.reps[1]}`}
                          </span>
                          {e.demo && <span className="setup-badge">{t('3D demo')}</span>}
                          {e.catalogId && catalogExercise(e.catalogId)?.videoId && (
                            <span className="setup-badge">{t('Video')}</span>
                          )}
                          <button
                            type="button"
                            className="secondary setup-replace-btn"
                            onClick={() => openReplace(e.id)}
                          >
                            {t('Replace')}
                          </button>
                          {replacingId === e.id && (
                            <span className="replace-panel">
                              {exerciseCatalog
                                .filter((c) => {
                                  const muscles =
                                    catalogExercise(e.catalogId ?? e.id)?.muscles ?? [];
                                  const eligible = reviewProfile
                                    ? matchingExercises(reviewProfile).some((m) => m.id === c.id)
                                    : true;
                                  return (
                                    c.id !== e.id &&
                                    eligible &&
                                    c.muscles.some((m) => muscles.includes(m)) &&
                                    !plan.exercises.some((x) => x.id === c.id)
                                  );
                                })
                                .slice(0, 6)
                                .map((c) => (
                                  <button
                                    key={c.id}
                                    type="button"
                                    className="setup-chip"
                                    onClick={() =>
                                      replaceExercise(e.id, coreToPlanExercise(c, e.sets.start))
                                    }
                                  >
                                    {t(c.name)} · {t(c.equipment)}
                                  </button>
                                ))}
                              {filterImported(replaceLibrary, {
                                equipmentIds: reviewProfile?.equipment,
                                muscle: (catalogExercise(e.catalogId ?? e.id)?.muscles ?? [])[0],
                              })
                                .filter((x) => !plan.exercises.some((p) => p.id === x.id))
                                .slice(0, 6)
                                .map((x) => (
                                  <button
                                    key={x.id}
                                    type="button"
                                    className="setup-chip"
                                    onClick={() =>
                                      replaceExercise(
                                        e.id,
                                        builderItem(
                                          importedToPlanExercise(x),
                                          x.muscles,
                                          e.sets.start,
                                        ).exercise,
                                      )
                                    }
                                  >
                                    {x.name} · {t(x.category)}
                                  </button>
                                ))}
                              <span className="small muted">
                                {t('Same muscle and your equipment first.')}
                              </span>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
                {plan.safety.length > 0 && (
                  <div className="setup-callout" role="note">
                    <strong>{t('Safety notes')}</strong>
                    <ul>
                      {plan.safety.map((s) => (
                        <li key={s}>{t(s)}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            <p className="setup-error" role="alert" aria-live="assertive">
              {t(error)}
            </p>
          </>
        )}
      </main>

      {entry === 'weekly' && (
        <footer className="setup-foot">
          <div className="setup-foot-inner">
            {step === 6 ? (
              <>
                <button type="button" className="secondary" onClick={() => go(5)}>
                  <ArrowLeft size={16} aria-hidden="true" /> {t('Back to adjust')}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={!plan || !reviewProfile}
                  onClick={() => plan && reviewProfile && onComplete(reviewProfile, plan)}
                >
                  {t('Start this plan')} <ArrowRight size={16} aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="secondary"
                  disabled={step === 0 || generating}
                  onClick={() => go(step - 1)}
                >
                  <ArrowLeft size={16} aria-hidden="true" /> {t('Go back')}
                </button>
                {step === 1 && bodyPhotos.length === 0 ? (
                  <button type="button" className="primary" onClick={next}>
                    {t('Skip')} <ArrowRight size={16} aria-hidden="true" />
                  </button>
                ) : (
                  step < 5 && (
                    <button type="button" className="primary" onClick={next}>
                      {t('Next')} <ArrowRight size={16} aria-hidden="true" />
                    </button>
                  )
                )}
              </>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
