import { useI18n } from '../../lib/i18n';
import { missingMuscles, matchingExercises } from '../../lib/exercise-catalog';
import { MUSCLES, MUSCLE_LABELS, muscleNames, type Muscle } from '../../lib/muscles';

const front: [Muscle, string][] = [
  ['chest', 'M48 46Q60 43 68 52V72Q54 75 42 63ZM92 46Q80 43 72 52V72Q86 75 98 63Z'],
  ['shoulders', 'M45 46Q30 47 27 62L41 69L47 58ZM95 46Q110 47 113 62L99 69L93 58Z'],
  ['biceps', 'M27 66L40 73L34 91L22 88ZM113 66L100 73L106 91L118 88Z'],
  ['forearms', 'M21 92L33 95L26 118L15 116ZM119 92L107 95L114 118L125 116Z'],
  ['abdominals', 'M57 76H83L80 110L70 120L60 110Z'],
  ['obliques', 'M43 69L54 77L57 108L48 112L43 93ZM97 69L86 77L83 108L92 112L97 93Z'],
  ['quadriceps', 'M48 116L67 126L62 168L46 170L43 147ZM92 116L73 126L78 168L94 170L97 147Z'],
];

const back: [Muscle, string][] = [
  ['traps', 'M62 38H78L96 49L87 59L70 79L53 59L44 49Z'],
  ['shoulders', 'M43 47Q30 47 27 62L41 69L50 58ZM97 47Q110 47 113 62L99 69L90 58Z'],
  ['triceps', 'M27 66L40 73L34 91L22 88ZM113 66L100 73L106 91L118 88Z'],
  ['forearms', 'M21 92L33 95L26 118L15 116ZM119 92L107 95L114 118L125 116Z'],
  ['back', 'M46 63L67 82V105L49 111L43 91ZM94 63L73 82V105L91 111L97 91Z'],
  ['glutes', 'M48 115L68 109V133Q51 142 44 132ZM92 115L72 109V133Q89 142 96 132Z'],
  ['hamstrings', 'M44 137Q53 143 66 137L62 169L46 171ZM96 137Q87 143 74 137L78 169L94 171Z'],
  ['calves', 'M46 177L61 174L58 209L49 211L43 192ZM94 177L79 174L82 209L91 211L97 192Z'],
];

type Props = {
  selected: Muscle[];
  onToggle: (muscle: Muscle) => void;
  profile: Parameters<typeof matchingExercises>[0];
};

export default function MusclePicker({ selected, onToggle, profile }: Props) {
  const { t } = useI18n();
  const candidates = matchingExercises(profile);
  const unavailable = missingMuscles(MUSCLES, candidates);
  const missing = missingMuscles(selected, candidates);
  return (
    <fieldset className="setup-fieldset">
      <legend>{t('Target muscles')}</legend>
      <p className="small muted" id="muscle-picker-help">
        {t(
          'Choose any regions to cover across your workouts. Leave the selection empty for a balanced plan.',
        )}
      </p>
      <div className="muscle-picker" aria-describedby="muscle-picker-help">
        <div className="muscle-maps" aria-hidden="true">
          {(
            [
              ['Front', front],
              ['Back view', back],
            ] as const
          ).map(([label, regions]) => (
            <figure key={label}>
              <svg viewBox="0 0 140 236">
                <path
                  className="muscle-silhouette"
                  d="M70 4C59 4 55 13 56 24L61 34L58 42L42 44Q28 45 25 59L13 117L9 133L15 138L23 128L28 122L42 78L43 96L46 110L41 138L44 173L42 191L47 218L44 231L58 230L62 219L66 174L70 139L74 174L78 219L82 230L96 231L93 218L98 191L96 173L99 138L94 110L97 96L98 78L112 122L117 128L125 138L131 133L127 117L115 59Q112 45 98 44L82 42L79 34L84 24C85 13 81 4 70 4Z"
                />
                {regions.map(([muscle, d]) => (
                  <path
                    key={muscle}
                    d={d}
                    className="muscle-region"
                    data-selected={selected.includes(muscle)}
                    onClick={() => onToggle(muscle)}
                  >
                    <title>{t(MUSCLE_LABELS[muscle])}</title>
                  </path>
                ))}
              </svg>
              <figcaption>{t(label)}</figcaption>
            </figure>
          ))}
        </div>
        <div className="setup-chips muscle-chips">
          {MUSCLES.map((muscle) => (
            <button
              type="button"
              key={muscle}
              className="setup-chip"
              aria-pressed={selected.includes(muscle)}
              title={
                unavailable.includes(muscle)
                  ? t('No match with the current equipment and limitations')
                  : undefined
              }
              onClick={() => onToggle(muscle)}
            >
              {t(MUSCLE_LABELS[muscle])}
            </button>
          ))}
        </div>
      </div>
      {missing.length > 0 && (
        <p className="small setup-error" role="status">
          {t('No matching exercise for')} {muscleNames(missing, t)}
          {t('. Adjust your equipment or muscle selection.')}
        </p>
      )}
    </fieldset>
  );
}
