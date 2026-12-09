export const MUSCLE_LABELS = {
  chest: 'Chest',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  back: 'Back',
  traps: 'Traps',
  abdominals: 'Abdominals',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quadriceps: 'Quadriceps',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
} as const;

export type Muscle = keyof typeof MUSCLE_LABELS;

export const MUSCLES = Object.keys(MUSCLE_LABELS) as Muscle[];

export const muscleNames = (muscles: readonly Muscle[], t = (name: string) => name) =>
  muscles.map((muscle) => t(MUSCLE_LABELS[muscle])).join(t(', '));
