import { useI18n } from '../lib/i18n';
import type { Muscle } from '../lib/muscles';

export type MuscleIntensity = Partial<Record<Muscle, number>>;
export type BodyModel = 'male' | 'female';

function fill(intensity = 0) {
  if (intensity <= 0) return '#d8dbe0';
  if (intensity < 0.34) return '#f6d365';
  if (intensity < 0.67) return '#f39c4a';
  return '#e5484d';
}

type Shape = { muscle: Muscle; d: string };
const FRONT: Shape[] = [
  {
    muscle: 'shoulders',
    d: 'M58 62 q-16 2 -18 20 q10 8 20 2 z M142 62 q16 2 18 20 q-10 8 -20 2 z',
  },
  {
    muscle: 'chest',
    d: 'M64 66 h32 q4 18 -4 26 h-26 q-8 -12 -2 -26 z M104 66 h32 q6 14 -2 26 h-26 q-8 -8 -4 -26 z',
  },
  {
    muscle: 'biceps',
    d: 'M44 88 q-8 26 -4 44 l14 2 q2 -24 2 -44 z M156 88 q8 26 4 44 l-14 2 q-2 -24 -2 -44 z',
  },
  {
    muscle: 'forearms',
    d: 'M40 136 q-4 30 2 48 l12 -2 q0 -26 -2 -48 z M160 136 q4 30 -2 48 l-12 -2 q0 -26 2 -48 z',
  },
  { muscle: 'abdominals', d: 'M86 96 h28 q4 34 -2 58 h-24 q-6 -24 -2 -58 z' },
  {
    muscle: 'obliques',
    d: 'M68 98 q-6 28 2 52 l14 2 q-4 -28 -2 -54 z M132 98 q6 28 -2 52 l-14 2 q4 -28 2 -54 z',
  },
  {
    muscle: 'quadriceps',
    d: 'M66 162 q-8 48 2 84 l24 0 q6 -42 2 -84 z M134 162 q8 48 -2 84 l-24 0 q-6 -42 -2 -84 z',
  },
  {
    muscle: 'calves',
    d: 'M70 254 q-4 38 2 66 l18 0 q4 -34 0 -66 z M130 254 q4 38 -2 66 l-18 0 q-4 -34 0 -66 z',
  },
];
const BACK: Shape[] = [
  { muscle: 'traps', d: 'M76 58 h48 l-10 34 h-28 z' },
  {
    muscle: 'shoulders',
    d: 'M58 62 q-16 2 -18 20 q10 8 20 2 z M142 62 q16 2 18 20 q-10 8 -20 2 z',
  },
  {
    muscle: 'back',
    d: 'M64 84 q14 -6 30 2 q-2 40 -14 62 q-16 -22 -16 -64 z M136 84 q-14 -6 -30 2 q2 40 14 62 q16 -22 16 -64 z',
  },
  {
    muscle: 'triceps',
    d: 'M44 88 q-8 26 -4 44 l14 2 q2 -24 2 -44 z M156 88 q8 26 4 44 l-14 2 q-2 -24 -2 -44 z',
  },
  {
    muscle: 'forearms',
    d: 'M40 136 q-4 30 2 48 l12 -2 q0 -26 -2 -48 z M160 136 q4 30 -2 48 l-12 -2 q0 -26 2 -48 z',
  },
  {
    muscle: 'glutes',
    d: 'M64 150 q16 -8 34 0 q2 26 -8 38 h-22 q-8 -18 -4 -38 z M136 150 q-16 -8 -34 0 q-2 26 8 38 h22 q8 -18 4 -38 z',
  },
  {
    muscle: 'hamstrings',
    d: 'M66 194 q-6 30 2 52 l24 0 q4 -26 0 -52 z M134 194 q6 30 -2 52 l-24 0 q-4 -26 0 -52 z',
  },
  {
    muscle: 'calves',
    d: 'M70 254 q-4 38 2 66 l18 0 q4 -34 0 -66 z M130 254 q4 38 -2 66 l-18 0 q-4 -34 0 -66 z',
  },
];

function Figure({
  shapes,
  intensity,
  model,
  label,
}: {
  shapes: Shape[];
  intensity: MuscleIntensity;
  model: BodyModel;
  label: string;
}) {
  const shoulder = model === 'male' ? 1 : 0.92;
  const hip = model === 'male' ? 1 : 1.08;
  return (
    <figure className="muscle-figure">
      <svg viewBox="0 0 200 340" role="img" aria-label={label}>
        <circle cx="100" cy="26" r="17" fill="#e8eaed" stroke="#b9bec7" />
        <g transform={`translate(100 0) scale(${shoulder} 1) translate(-100 0)`}>
          <path d="M62 52 q38 -14 76 0 l6 104 q-44 14 -88 0 z" fill="#eef0f2" stroke="#b9bec7" />
        </g>
        <path d="M42 66 q-14 60 -6 122 l16 2 q-2 -64 6 -116 z" fill="#eef0f2" stroke="#b9bec7" />
        <path d="M158 66 q14 60 6 122 l-16 2 q2 -64 -6 -116 z" fill="#eef0f2" stroke="#b9bec7" />
        <g transform={`translate(100 0) scale(${hip} 1) translate(-100 0)`}>
          <path d="M64 152 h72 l-4 96 h-24 l-8 -70 -8 70 h-24 z" fill="#eef0f2" stroke="#b9bec7" />
        </g>
        <path
          d="M68 248 h24 l-2 76 h-20 z M108 248 h24 l-2 76 h-20 z"
          fill="#eef0f2"
          stroke="#b9bec7"
        />
        {shapes.map((s) => (
          <path
            key={s.muscle}
            d={s.d}
            fill={fill(intensity[s.muscle])}
            stroke="#ffffff"
            strokeWidth="1.5"
            opacity={intensity[s.muscle] ? 0.95 : 0.55}
          >
            <title>{s.muscle}</title>
          </path>
        ))}
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}

export default function MuscleMap({
  intensity,
  model,
}: {
  intensity: MuscleIntensity;
  model: BodyModel;
}) {
  const { t } = useI18n();
  return (
    <div className="muscle-map">
      <Figure shapes={FRONT} intensity={intensity} model={model} label={t('Front')} />
      <Figure shapes={BACK} intensity={intensity} model={model} label={t('Back')} />
    </div>
  );
}

/** Normalise per-muscle set counts into 0..1 intensities for the map. */
export function intensityFromSets(counts: Partial<Record<Muscle, number>>): MuscleIntensity {
  const max = Math.max(1, ...Object.values(counts).map((v) => v ?? 0));
  const out: MuscleIntensity = {};
  for (const [muscle, count] of Object.entries(counts))
    if (count) out[muscle as Muscle] = count / max;
  return out;
}
