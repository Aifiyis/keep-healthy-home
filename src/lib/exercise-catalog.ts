import { muscleNames, type Muscle } from './muscles';
import { exercises, type Exercise } from './training';
import type { Plan, Profile } from './plan';
import { PROMOTED_EXERCISES } from './core-catalog.generated';

type Tags = {
  muscles: readonly Muscle[];
  // Each group is required. Any one item within a group satisfies that requirement.
  requires?: readonly (readonly string[])[];
  avoidFor?: readonly string[];
  videoId?: string;
  regularOnly?: boolean;
  /** Promoted-from-imported-library metadata (core-catalog.generated.ts). */
  nameZh?: string;
  difficulty?: string;
  pattern?: string;
  sourceCategory?: string;
  videos?: { front: string | null; side: string | null };
  instructionsEn?: string[];
  promoted?: boolean;
};

export type CatalogExercise = Exercise & Tags;

const tags: Record<string, Tags> = {
  squat: { muscles: ['quadriceps', 'glutes'], requires: [['chair', 'bench', 'incline-bench']] },
  press: {
    muscles: ['chest', 'triceps'],
    requires: [['dumbbells'], ['bench', 'incline-bench']],
    avoidFor: ['Shoulder'],
  },
  row: {
    muscles: ['back', 'biceps'],
    // Chest-supported on an incline bench (matches its demonstration
    // video); without one the planner uses other row variants instead.
    requires: [['dumbbells'], ['incline-bench']],
  },
  bridge: { muscles: ['glutes'] },
  heel: { muscles: ['abdominals'] },
  split: {
    muscles: ['quadriceps', 'glutes'],
    requires: [['support', 'wall']],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
  },
  pushup: {
    muscles: ['chest', 'triceps'],
    requires: [['wall']],
    avoidFor: ['Shoulder', 'Wrist / hand'],
  },
  bird: { muscles: ['abdominals', 'obliques'], avoidFor: ['Wrist / hand'] },
  curl: {
    muscles: ['biceps'],
    requires: [['dumbbells']],
    avoidFor: ['Elbow'],
  },
};

const supplemental: CatalogExercise[] = [
  // Video IDs from Workout Cool's MIT-licensed data/sample-exercises.csv.
  {
    id: 'wc-barbell-reverse-lunge',
    name: 'Barbell alternating reverse lunge',
    group: 'Legs',
    range: [6, 10],
    side: true,
    weighted: true,
    equipment: 'Barbell and plates',
    requires: [['barbell']],
    muscles: ['quadriceps', 'glutes'],
    videoId: 'NmfQzqGktgs',
    avoidFor: ['Knee', 'Hip', 'Ankle / foot', 'Lower back', 'Shoulder', 'Upper back / neck'],
    cue: 'Step back softly. Keep your front foot planted.',
    steps: [
      'Start with a light bar supported across your upper back.',
      'Step back with one leg and bend both knees to a comfortable depth.',
      'Press through the front foot to stand, then alternate sides.',
    ],
    avoid: 'Avoid loading the bar until you can balance through the whole movement.',
  },
  {
    id: 'wc-cable-face-pull',
    name: 'Cable face pull',
    group: 'Shoulders & upper back',
    range: [10, 15],
    weighted: true,
    equipment: 'Cable machine + rope attachment',
    requires: [['cable'], ['rope']],
    muscles: ['shoulders', 'traps'],
    videoId: '3ZViIERC1QQ',
    avoidFor: ['Shoulder', 'Upper back / neck', 'Elbow', 'Wrist / hand'],
    cue: 'Pull the rope apart. Keep your ribs steady.',
    steps: [
      'Set a rope attachment around eye height and take a balanced stance.',
      'Pull the ends towards either side of your face with a controlled range.',
      'Straighten your arms slowly without letting the stack drop.',
    ],
    avoid: 'Avoid leaning back or using momentum.',
  },
  {
    id: 'wc-bench-hops',
    name: 'Bench hops',
    group: 'Plyometrics',
    range: [5, 8],
    equipment: 'Stable flat bench',
    requires: [['bench']],
    muscles: ['quadriceps', 'calves'],
    videoId: 'R3TCOHRwCl8',
    regularOnly: true,
    avoidFor: [
      'Lower back',
      'Upper back / neck',
      'Shoulder',
      'Elbow',
      'Wrist / hand',
      'Hip',
      'Knee',
      'Ankle / foot',
    ],
    cue: 'Land quietly. Reset your balance between jumps.',
    steps: [
      'Stand with feet shoulder-width apart in front of a low, stable bench.',
      'Bend your hips and knees slightly, then jump over the bench with both feet.',
      'Land softly with your knees bent and regain your balance before repeating.',
    ],
    avoid: 'Avoid high jumps, hard landings or hopping when fatigued.',
  },
  {
    id: 'bodyweight-squat',
    name: 'Bodyweight squat',
    group: 'Legs',
    range: [8, 12],
    equipment: 'None',
    muscles: ['quadriceps', 'glutes'],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
    cue: 'Sit down between your hips and stand smoothly.',
    steps: [
      'Stand with feet in a comfortable stance.',
      'Bend your knees and hips to a comfortable depth.',
      'Push the floor away and stand tall.',
    ],
    avoid: 'Avoid forcing depth or letting your heels lift.',
  },
  {
    id: 'heel-dig-bridge',
    name: 'Heel-dig bridge',
    group: 'Posterior chain',
    range: [8, 12],
    equipment: 'Floor',
    muscles: ['hamstrings', 'glutes'],
    avoidFor: ['Hip', 'Knee'],
    cue: 'Press through your heels and lift only as far as you can control.',
    steps: [
      'Lie with knees bent and heels a little farther away than in a standard bridge.',
      'Press the heels down and lift your hips a small distance.',
      'Pause briefly and lower under control.',
    ],
    avoid: 'Avoid arching your back to lift higher.',
  },
  {
    id: 'prone-w',
    name: 'Prone W raise',
    group: 'Upper back',
    range: [8, 12],
    equipment: 'Floor',
    muscles: ['back', 'traps', 'shoulders'],
    avoidFor: ['Shoulder', 'Upper back / neck'],
    cue: 'Draw your shoulder blades back gently.',
    steps: [
      'Lie face down with elbows bent and arms arranged like a W.',
      'Keep your gaze down and lift your hands and elbows slightly.',
      'Pause and lower slowly.',
    ],
    avoid: 'Avoid shrugging or lifting your chest to gain height.',
  },
  {
    id: 'prone-yw',
    name: 'Prone Y to W',
    group: 'Upper back',
    range: [6, 10],
    equipment: 'Floor',
    muscles: ['back', 'traps', 'shoulders'],
    avoidFor: ['Shoulder', 'Upper back / neck'],
    cue: 'Reach into a Y, then pull into a W.',
    steps: [
      'Lie face down with arms extended overhead in a Y shape, thumbs up.',
      'Lift your arms slightly, then bend your elbows and pull them down beside your ribs into a W, squeezing your shoulder blades.',
      'Extend back to the Y under control, then lower and repeat.',
    ],
    avoid: 'Avoid shrugging towards your ears or lifting your chest off the floor.',
  },
  {
    id: 'dumbbell-wrist-extension',
    name: 'Dumbbell wrist extension',
    group: 'Forearms',
    range: [10, 15],
    weighted: true,
    side: true,
    equipment: 'Dumbbell + stable seat',
    muscles: ['forearms'],
    requires: [['dumbbells'], ['bench', 'incline-bench', 'chair']],
    avoidFor: ['Wrist / hand', 'Elbow'],
    cue: 'Keep your forearm still and use a very light weight.',
    steps: [
      'Sit and rest your forearm on your thigh, palm down, with the wrist just past the knee.',
      'Lift the back of your hand through a comfortable range.',
      'Lower slowly and repeat on the other side.',
    ],
    avoid: 'Avoid moving the elbow or forcing the wrist past its comfortable range.',
  },
];

// Expanded library: equipment-specific options so selected kit actually changes the plan.
// Plank variants require a mat for forearms/elbows; other floor work says "floor or mat"
// without a hard mat requirement, so having no mat does not remove most floor options.
const expanded: CatalogExercise[] = [
  {
    id: 'goblet-squat',
    name: 'Dumbbell goblet squat',
    group: 'Legs',
    range: [8, 12],
    weighted: true,
    equipment: 'One dumbbell',
    muscles: ['quadriceps', 'glutes'],
    requires: [['dumbbells']],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
    cue: 'Hold the weight close. Sit between your hips.',
    steps: [
      'Hold one dumbbell vertically at your chest with both hands.',
      'Bend your hips and knees to a comfortable depth.',
      'Push the floor away and stand tall.',
    ],
    avoid: 'Avoid letting your heels lift or knees collapse inward.',
  },
  {
    id: 'dumbbell-romanian-deadlift',
    name: 'Dumbbell Romanian deadlift',
    group: 'Posterior chain',
    range: [8, 12],
    weighted: true,
    equipment: 'Two dumbbells',
    muscles: ['hamstrings', 'glutes', 'back'],
    requires: [['dumbbells']],
    avoidFor: ['Lower back', 'Hip'],
    cue: 'Push your hips back. Keep the weights close.',
    steps: [
      'Stand tall holding dumbbells in front of your thighs.',
      'Soften your knees and hinge your hips back with a flat back.',
      'Squeeze your glutes to stand when you feel a hamstring stretch.',
    ],
    avoid: 'Avoid rounding your back or turning it into a squat.',
  },
  {
    id: 'dumbbell-floor-press',
    name: 'Dumbbell floor press',
    group: 'Chest & arms',
    range: [8, 12],
    weighted: true,
    equipment: 'Two dumbbells + floor or exercise mat',
    muscles: ['chest', 'triceps', 'shoulders'],
    requires: [['dumbbells']],
    avoidFor: ['Shoulder', 'Elbow', 'Wrist / hand'],
    cue: 'Press smoothly. Let your upper arms touch lightly.',
    steps: [
      'Lie on the floor holding dumbbells above your chest.',
      'Lower until your upper arms lightly touch the floor.',
      'Press up without banging the dumbbells together.',
    ],
    avoid: 'Avoid flaring your elbows wide or dropping the weights.',
  },
  {
    id: 'dumbbell-overhead-press',
    name: 'Dumbbell overhead press',
    group: 'Shoulders & upper back',
    range: [6, 10],
    weighted: true,
    equipment: 'Two dumbbells',
    muscles: ['shoulders', 'triceps', 'traps'],
    requires: [['dumbbells']],
    avoidFor: ['Shoulder', 'Upper back / neck', 'Elbow'],
    cue: 'Brace your trunk. Press without leaning back.',
    steps: [
      'Hold light dumbbells at shoulder height, seated or standing.',
      'Brace your abdomen and press overhead to a comfortable height.',
      'Lower slowly to shoulder height.',
    ],
    avoid: 'Avoid arching your back or pressing through shoulder pain.',
  },
  {
    id: 'dumbbell-lateral-raise',
    name: 'Dumbbell lateral raise',
    group: 'Shoulders & upper back',
    range: [10, 15],
    weighted: true,
    equipment: 'Two light dumbbells',
    muscles: ['shoulders', 'traps'],
    requires: [['dumbbells']],
    avoidFor: ['Shoulder', 'Upper back / neck', 'Elbow'],
    cue: 'Lead with your elbows. Stop below shoulder height.',
    steps: [
      'Stand tall with light dumbbells by your sides.',
      'Raise your arms out to the sides with slightly bent elbows.',
      'Lower slowly without swinging.',
    ],
    avoid: 'Avoid shrugging or using momentum.',
  },
  {
    id: 'hammer-curl',
    name: 'Dumbbell hammer curl',
    group: 'Arms',
    range: [8, 12],
    weighted: true,
    equipment: 'Two dumbbells',
    muscles: ['biceps', 'forearms'],
    requires: [['dumbbells']],
    avoidFor: ['Elbow', 'Wrist / hand'],
    cue: 'Palms face each other. Elbows stay close.',
    steps: [
      'Hold dumbbells with palms facing each other.',
      'Curl the weights towards your shoulders.',
      'Lower slowly with control.',
    ],
    avoid: 'Avoid rocking your trunk or swinging the weights.',
  },
  {
    id: 'overhead-triceps-extension',
    name: 'Dumbbell overhead triceps extension',
    group: 'Arms',
    range: [8, 12],
    weighted: true,
    equipment: 'One dumbbell',
    muscles: ['triceps'],
    requires: [['dumbbells']],
    avoidFor: ['Shoulder', 'Elbow'],
    cue: 'Keep your upper arms still. Move only at the elbows.',
    steps: [
      'Hold one light dumbbell with both hands overhead.',
      'Bend your elbows to lower it behind your head comfortably.',
      'Straighten your elbows to lift it again.',
    ],
    avoid: 'Avoid flaring your elbows or forcing the shoulder range.',
  },
  {
    id: 'one-arm-dumbbell-row',
    name: 'One-arm dumbbell row',
    group: 'Back & arms',
    range: [8, 12],
    side: true,
    weighted: true,
    equipment: 'One dumbbell + bench, chair or support',
    muscles: ['back', 'biceps', 'traps'],
    requires: [['dumbbells'], ['bench', 'incline-bench', 'chair', 'support']],
    avoidFor: ['Shoulder', 'Elbow', 'Lower back'],
    cue: 'Support yourself well. Pull your elbow to your hip.',
    steps: [
      'Place one hand on a bench, chair or stable support.',
      'Hold a dumbbell below your shoulder with a flat back.',
      'Pull your elbow towards your hip, then lower slowly and switch sides.',
    ],
    avoid: 'Avoid twisting your trunk or shrugging.',
  },
  {
    id: 'dumbbell-bent-over-row',
    name: 'Dumbbell bent-over row',
    group: 'Back & arms',
    range: [8, 12],
    weighted: true,
    equipment: 'Two dumbbells',
    muscles: ['back', 'biceps', 'traps'],
    requires: [['dumbbells']],
    avoidFor: ['Lower back', 'Shoulder', 'Elbow'],
    cue: 'Hinge flat. Pull both elbows back.',
    steps: [
      'Hold a dumbbell in each hand and hinge at the hips with a flat back, knees soft.',
      'Let the weights hang below your shoulders, then pull both elbows back towards your hips.',
      'Squeeze your shoulder blades, lower slowly, and keep the hinge until the set ends.',
    ],
    avoid: 'Avoid rounding your back, standing up to swing the weights or shrugging.',
  },
  {
    id: 'dumbbell-step-up',
    name: 'Dumbbell step-up',
    group: 'Legs',
    range: [6, 10],
    side: true,
    weighted: true,
    equipment: 'Dumbbells + low stable bench or chair',
    muscles: ['quadriceps', 'glutes', 'calves'],
    requires: [['dumbbells'], ['bench', 'incline-bench', 'chair']],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
    cue: 'Use a low step. Press through the whole foot.',
    steps: [
      'Stand facing a low, stable step holding light dumbbells.',
      'Place one whole foot on the step and stand up through that leg.',
      'Step down slowly and complete both sides.',
    ],
    avoid: 'Avoid pushing hard off the floor leg or using a high step.',
  },
  {
    id: 'suitcase-carry',
    name: 'Suitcase carry',
    group: 'Core control',
    range: [20, 40],
    side: true,
    weighted: true,
    equipment: 'One dumbbell or kettlebell',
    muscles: ['forearms', 'obliques', 'traps'],
    requires: [['dumbbells', 'kettlebell']],
    avoidFor: ['Shoulder', 'Elbow', 'Wrist / hand', 'Lower back'],
    cue: 'Walk tall. Do not lean away from the weight.',
    steps: [
      'Pick up one weight beside you with a flat back.',
      'Walk slowly for the target seconds, keeping your ribs stacked over your pelvis.',
      'Set the weight down under control and switch sides.',
    ],
    avoid: 'Avoid rushing, leaning sideways or gripping through pain.',
  },
  {
    id: 'band-row',
    name: 'Resistance band row',
    group: 'Back & arms',
    range: [10, 15],
    equipment: 'Resistance band + secure anchor',
    muscles: ['back', 'biceps', 'traps'],
    requires: [['bands']],
    avoidFor: ['Shoulder', 'Elbow'],
    cue: 'Chest tall. Pull your elbows back.',
    steps: [
      'Anchor the band securely at chest height and hold both ends.',
      'Step back until the band is lightly taut.',
      'Pull your elbows back, squeeze your shoulder blades, then return slowly.',
    ],
    avoid: 'Avoid shrugging or letting the band snap back.',
  },
  {
    id: 'band-face-pull',
    name: 'Resistance band face pull',
    group: 'Shoulders & upper back',
    range: [10, 15],
    equipment: 'Resistance band + secure anchor',
    muscles: ['shoulders', 'traps', 'back'],
    requires: [['bands']],
    avoidFor: ['Shoulder', 'Upper back / neck', 'Elbow'],
    cue: 'Pull apart towards your face. Keep ribs steady.',
    steps: [
      'Anchor the band around eye height.',
      'Hold the ends and step back until lightly taut.',
      'Pull the ends beside your face, then return slowly.',
    ],
    avoid: 'Avoid leaning back or pulling through shoulder pain.',
  },
  {
    id: 'band-glute-bridge-abduction',
    name: 'Band glute bridge abduction',
    group: 'Hips',
    range: [10, 15],
    equipment: 'Resistance band + floor or exercise mat',
    muscles: ['glutes', 'hamstrings'],
    requires: [['bands']],
    avoidFor: ['Hip', 'Knee'],
    cue: 'Lift your hips, then press your knees out gently.',
    steps: [
      'Place a loop band above your knees and lie with feet flat.',
      'Lift into a glute bridge.',
      'Press your knees out a little, return them, then lower your hips.',
    ],
    avoid: 'Avoid arching your back or forcing your knees wide.',
  },
  {
    id: 'band-overhead-press',
    name: 'Resistance band overhead press',
    group: 'Shoulders & upper back',
    range: [8, 12],
    equipment: 'Resistance band',
    muscles: ['shoulders', 'triceps'],
    requires: [['bands']],
    avoidFor: ['Shoulder', 'Upper back / neck', 'Elbow'],
    cue: 'Brace your trunk. Press without leaning back.',
    steps: [
      'Stand on the middle of the band and hold the ends at shoulder height.',
      'Press overhead to a comfortable height.',
      'Lower slowly against the band.',
    ],
    avoid: 'Avoid using a band so strong that your back arches.',
  },
  {
    id: 'band-chest-press',
    name: 'Resistance band chest press',
    group: 'Chest & arms',
    range: [10, 15],
    equipment: 'Resistance band + secure anchor',
    muscles: ['chest', 'triceps', 'shoulders'],
    requires: [['bands']],
    avoidFor: ['Shoulder', 'Elbow', 'Wrist / hand'],
    cue: 'Press forwards. Keep your trunk steady.',
    steps: [
      'Anchor the band behind you at chest height.',
      'Hold the ends beside your chest and step forwards until lightly taut.',
      'Press your hands forwards, then return slowly.',
    ],
    avoid: 'Avoid shrugging or letting the band pull you backwards.',
  },
  {
    id: 'band-pull-apart',
    name: 'Resistance band pull-apart',
    group: 'Shoulders & upper back',
    range: [10, 15],
    equipment: 'Resistance band',
    muscles: ['shoulders', 'traps', 'back'],
    requires: [['bands']],
    avoidFor: ['Shoulder', 'Upper back / neck', 'Elbow'],
    cue: 'Keep elbows soft. Pull the band apart slowly.',
    steps: [
      'Hold a light band in front of your chest with straightish arms.',
      'Pull your hands apart until the band nears your chest.',
      'Return slowly without shrugging.',
    ],
    avoid: 'Avoid bending your wrists or using momentum.',
  },
  {
    id: 'kettlebell-deadlift',
    name: 'Kettlebell deadlift',
    group: 'Posterior chain',
    range: [8, 12],
    weighted: true,
    equipment: 'Kettlebell',
    muscles: ['glutes', 'hamstrings', 'back', 'forearms'],
    requires: [['kettlebell']],
    avoidFor: ['Lower back', 'Hip'],
    cue: 'Hinge, do not squat. Keep the bell close.',
    steps: [
      'Stand with the kettlebell between your feet.',
      'Hinge your hips back and grip the handle with a flat back.',
      'Push the floor away and stand tall, then hinge to lower it.',
    ],
    avoid: 'Avoid rounding your back or jerking the bell off the floor.',
  },
  {
    id: 'kettlebell-swing',
    name: 'Kettlebell swing',
    group: 'Posterior chain',
    range: [8, 12],
    weighted: true,
    equipment: 'Kettlebell',
    muscles: ['glutes', 'hamstrings', 'back', 'forearms'],
    requires: [['kettlebell']],
    avoidFor: ['Lower back', 'Hip', 'Shoulder', 'Upper back / neck'],
    regularOnly: true,
    cue: 'Hinge sharply. Let the bell float; do not lift with your arms.',
    steps: [
      'Only use this if you already know the swing and can deadlift pain-free.',
      'Hike the bell back between your legs, then snap your hips forwards.',
      'Let it float to chest height, hinge late, and stop the set while form is crisp.',
    ],
    avoid:
      'Avoid squatting, leaning back, or continuing when your back feels tired. Stop immediately for back pain.',
  },
  {
    id: 'kettlebell-goblet-squat',
    name: 'Kettlebell goblet squat',
    group: 'Legs',
    range: [8, 12],
    weighted: true,
    equipment: 'Kettlebell',
    muscles: ['quadriceps', 'glutes'],
    requires: [['kettlebell']],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
    cue: 'Hold the bell close. Sit between your hips.',
    steps: [
      'Hold the kettlebell by the horns at your chest.',
      'Squat to a comfortable depth with heels down.',
      'Push the floor away and stand tall.',
    ],
    avoid: 'Avoid letting your knees collapse inward.',
  },
  {
    id: 'dead-hang',
    name: 'Dead hang',
    group: 'Back & arms',
    range: [10, 30],
    equipment: 'Pull-up bar',
    muscles: ['forearms', 'back', 'shoulders'],
    requires: [['pullup-bar']],
    avoidFor: ['Shoulder', 'Elbow', 'Wrist / hand'],
    cue: 'Hang quietly. Keep a secure grip and step down safely.',
    steps: [
      'Grip the bar with both hands and keep a step or floor close below.',
      'Lift your feet only as much as feels secure and hang for the target seconds.',
      'Put your feet down before releasing the bar.',
    ],
    avoid: 'Avoid dropping from the bar or hanging through shoulder pain.',
  },
  {
    id: 'assisted-pull-up',
    name: 'Assisted pull-up or slow lowering',
    group: 'Back & arms',
    range: [3, 8],
    equipment: 'Pull-up bar + chair, bench, support or band',
    muscles: ['back', 'biceps', 'forearms'],
    requires: [['pullup-bar'], ['chair', 'bench', 'incline-bench', 'support', 'bands']],
    avoidFor: ['Shoulder', 'Elbow', 'Wrist / hand'],
    cue: 'Use enough help to move smoothly. Lower slowly.',
    steps: [
      'Set a chair, bench or band so you can assist with your legs.',
      'Pull your chest towards the bar only as high as you can control.',
      'Lower slowly and step down safely.',
    ],
    avoid: 'Avoid kicking, dropping suddenly or forcing the top position.',
  },
  {
    id: 'cardio-machine-intervals',
    name: 'Cardio machine intervals',
    group: 'Warm-up & cardio',
    range: [6, 10],
    equipment: 'Bike, rower or treadmill',
    muscles: ['quadriceps', 'calves', 'hamstrings'],
    requires: [['cardio']],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
    cue: 'Alternate brisk and easy efforts. You should still be able to speak in short phrases.',
    steps: [
      'Warm up easily for several minutes.',
      'Do one brisk interval, then recover easily; repeat for the target rounds.',
      'Cool down easily and stop if you feel dizzy or chest discomfort.',
    ],
    avoid: 'Avoid sprinting, holding your breath or increasing speed and resistance together.',
  },
  {
    id: 'steady-cardio-machine',
    name: 'Steady cardio machine',
    group: 'Warm-up & cardio',
    range: [10, 20],
    equipment: 'Bike, rower or treadmill',
    muscles: ['quadriceps', 'calves', 'hamstrings'],
    requires: [['cardio']],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
    cue: 'Keep an easy, conversational pace for the target minutes.',
    steps: [
      'Set a light resistance or speed you can sustain.',
      'Move steadily and breathe comfortably.',
      'Slow down for the final minutes.',
    ],
    avoid: 'Avoid gripping tightly, hunching over or pushing through joint pain.',
  },
  {
    id: 'dead-bug',
    name: 'Dead bug',
    group: 'Core control',
    range: [6, 10],
    side: true,
    equipment: 'Floor or exercise mat',
    muscles: ['abdominals', 'obliques'],
    avoidFor: ['Lower back', 'Hip'],
    cue: 'Move one limb at a time. Keep your pelvis quiet.',
    steps: [
      'Lie on your back with arms up and knees bent above your hips.',
      'Lower one arm or extend the opposite leg a small distance.',
      'Return and alternate sides without rocking.',
    ],
    avoid: 'Avoid arching your back or holding your breath.',
  },
  {
    id: 'forearm-plank',
    name: 'Forearm plank',
    group: 'Core control',
    range: [15, 40],
    equipment: 'Exercise mat',
    muscles: ['abdominals', 'obliques', 'shoulders'],
    requires: [['mat']],
    avoidFor: ['Shoulder', 'Elbow', 'Wrist / hand', 'Lower back'],
    cue: 'Make one long line. Breathe steadily.',
    steps: [
      'Place your forearms on the mat with elbows under your shoulders.',
      'Step your feet back or keep knees down for an easier version.',
      'Hold for the target seconds without letting your hips sag.',
    ],
    avoid: 'Avoid holding your breath or continuing with back or shoulder pain.',
  },
  {
    id: 'side-plank',
    name: 'Side plank',
    group: 'Core control',
    range: [10, 30],
    side: true,
    equipment: 'Exercise mat',
    muscles: ['obliques', 'abdominals', 'shoulders'],
    requires: [['mat']],
    avoidFor: ['Shoulder', 'Elbow', 'Wrist / hand'],
    cue: 'Stack your hips. Use bent knees if needed.',
    steps: [
      'Lie on one side with your forearm on the mat.',
      'Lift your hips with knees bent or legs straight.',
      'Hold for the target seconds, then switch sides.',
    ],
    avoid: 'Avoid rolling forwards or shrugging into your neck.',
  },
  {
    id: 'reverse-lunge',
    name: 'Reverse lunge',
    group: 'Legs & balance',
    range: [6, 10],
    side: true,
    equipment: 'None',
    muscles: ['quadriceps', 'glutes', 'hamstrings'],
    avoidFor: ['Knee', 'Hip', 'Ankle / foot'],
    cue: 'Step back softly. Keep your front foot planted.',
    steps: [
      'Stand tall near a support if you want balance help.',
      'Step one leg back and bend both knees a little.',
      'Press through the front foot to return, then switch sides.',
    ],
    avoid: 'Avoid a narrow stance or forcing depth.',
  },
  {
    id: 'wall-sit',
    name: 'Wall sit',
    group: 'Legs',
    range: [15, 40],
    equipment: 'Clear wall space',
    muscles: ['quadriceps', 'glutes'],
    requires: [['wall']],
    avoidFor: ['Knee', 'Hip'],
    cue: 'Slide down only as far as your knees allow.',
    steps: [
      'Stand with your back against a wall and feet forwards.',
      'Slide down a small distance, keeping knees over your feet.',
      'Hold for the target seconds, then stand up slowly.',
    ],
    avoid: 'Avoid sliding into a deep position or holding through knee pain.',
  },
  {
    id: 'superman',
    name: 'Superman hold',
    group: 'Posterior chain',
    range: [6, 10],
    equipment: 'Floor or exercise mat',
    muscles: ['back', 'glutes', 'hamstrings', 'traps'],
    avoidFor: ['Lower back', 'Shoulder', 'Upper back / neck'],
    cue: 'Lift a little. Keep your neck long.',
    steps: [
      'Lie face down with arms by your sides or reaching forwards.',
      'Lift your chest and thighs slightly while looking down.',
      'Pause briefly and lower slowly.',
    ],
    avoid: 'Avoid lifting high, kicking or holding your breath.',
  },
  {
    id: 'single-leg-calf-raise',
    name: 'Single-leg calf raise',
    group: 'Lower legs',
    range: [8, 12],
    side: true,
    equipment: 'Stable support or wall',
    muscles: ['calves'],
    requires: [['support', 'wall']],
    avoidFor: ['Ankle / foot', 'Knee'],
    cue: 'Rise straight up. Lower slowly.',
    steps: [
      'Hold a support and stand on one foot.',
      'Rise onto the ball of your foot.',
      'Lower slowly, complete the set, then switch sides.',
    ],
    avoid: 'Avoid bouncing or rolling onto the outer foot.',
  },
  {
    id: 'marching-glute-bridge',
    name: 'Marching glute bridge',
    group: 'Hips',
    range: [6, 10],
    side: true,
    equipment: 'Floor or exercise mat',
    muscles: ['glutes', 'hamstrings', 'abdominals'],
    avoidFor: ['Hip', 'Lower back'],
    cue: 'Keep your pelvis level as each foot lifts.',
    steps: [
      'Lift into a glute bridge with feet flat.',
      'Lift one foot a few centimetres without tilting your pelvis.',
      'Replace it and alternate sides.',
    ],
    avoid: 'Avoid arching your back or rushing.',
  },
  {
    id: 'incline-push-up',
    name: 'Incline push-up',
    group: 'Chest & arms',
    range: [8, 12],
    equipment: 'Bench, chair, stable support or wall',
    muscles: ['chest', 'triceps', 'shoulders'],
    requires: [['bench', 'incline-bench', 'chair', 'support', 'wall']],
    avoidFor: ['Shoulder', 'Wrist / hand', 'Elbow'],
    cue: 'Use a height you can control. Move as one line.',
    steps: [
      'Place your hands on a stable raised surface.',
      'Step back and bend your elbows to lower your chest.',
      'Press away while keeping your trunk steady.',
    ],
    avoid: 'Avoid letting your hips sag or using an unstable surface.',
  },
  {
    id: 'barbell-romanian-deadlift',
    name: 'Barbell Romanian deadlift',
    group: 'Posterior chain',
    range: [6, 10],
    weighted: true,
    equipment: 'Barbell and plates',
    muscles: ['hamstrings', 'glutes', 'back', 'forearms'],
    requires: [['barbell']],
    avoidFor: ['Lower back', 'Hip', 'Wrist / hand'],
    cue: 'Push your hips back. Keep the bar close.',
    steps: [
      'Stand tall holding the bar in front of your thighs.',
      'Soften your knees and hinge your hips back with a flat back.',
      'Stand by squeezing your glutes when you feel a hamstring stretch.',
    ],
    avoid: 'Avoid rounding your back or using a load you cannot set down safely.',
  },
  {
    id: 'barbell-floor-press',
    name: 'Barbell floor press',
    group: 'Chest & arms',
    range: [6, 10],
    weighted: true,
    equipment: 'Barbell and plates',
    muscles: ['chest', 'triceps', 'shoulders'],
    requires: [['barbell']],
    avoidFor: ['Shoulder', 'Elbow', 'Wrist / hand'],
    cue: 'Use a light bar and a safe 设置. Press smoothly.',
    steps: [
      'Lie on the floor with the bar safely supported or handed to you.',
      'Lower until your upper arms lightly touch the floor.',
      'Press up and return the bar to its supports under control.',
    ],
    avoid: 'Avoid training alone with a bar you cannot safely rack or escape from.',
  },
  {
    id: 'cable-row',
    name: 'Cable row',
    group: 'Back & arms',
    range: [10, 15],
    weighted: true,
    equipment: 'Cable machine + handle',
    muscles: ['back', 'biceps', 'traps'],
    requires: [['cable']],
    avoidFor: ['Shoulder', 'Elbow', 'Lower back'],
    cue: 'Chest tall. Pull your elbows back.',
    steps: [
      'Sit or stand facing the cable with a tall trunk.',
      'Pull the handle towards your lower ribs.',
      'Straighten your arms slowly without rounding your back.',
    ],
    avoid: 'Avoid rocking your trunk or shrugging.',
  },
  {
    id: 'cable-triceps-pushdown',
    name: 'Cable triceps pushdown',
    group: 'Arms',
    range: [10, 15],
    weighted: true,
    equipment: 'Cable machine + rope attachment',
    muscles: ['triceps'],
    requires: [['cable'], ['rope']],
    avoidFor: ['Elbow', 'Shoulder', 'Wrist / hand'],
    cue: 'Elbows stay by your sides. Press down smoothly.',
    steps: [
      'Set the rope high and hold both ends.',
      'Keep your elbows beside your trunk and press your hands down.',
      'Let your hands rise slowly without your elbows drifting forwards.',
    ],
    avoid: 'Avoid leaning your whole body into the cable.',
  },
];

/** Hand-written core: 54 exercises with full Chinese copy and 3D/video demos. */
export const HANDWRITTEN_COUNT = exercises.length + supplemental.length + expanded.length;

export const exerciseCatalog: CatalogExercise[] = [
  ...exercises.map((exercise) => ({ ...exercise, ...tags[exercise.id] })),
  ...supplemental,
  ...expanded,
  // Promoted slice of the imported library (see scripts/build-exercise-index.mjs):
  // same planner parameters as the hand-written core, inferred deterministically.
  ...PROMOTED_EXERCISES.map((exercise) => ({ ...exercise, promoted: true })),
];

const catalogById = new Map(exerciseCatalog.map((exercise) => [exercise.id, exercise]));

export const catalogExercise = (id: string) => catalogById.get(id);

export function matchingExercises(profile: Pick<Profile, 'equipment' | 'injuries' | 'experience'>) {
  const owned = new Set(profile.equipment);
  const injuries = new Set(profile.injuries.map(({ area }) => area));
  return exerciseCatalog.filter(
    (exercise) =>
      (!exercise.regularOnly || profile.experience === 'regular') &&
      !exercise.avoidFor?.some((area) => injuries.has(area)) &&
      (!exercise.requires || exercise.requires.every((group) => group.some((id) => owned.has(id)))),
  );
}

export function missingMuscles(targets: readonly Muscle[], candidates: readonly CatalogExercise[]) {
  const covered = new Set(candidates.flatMap((exercise) => exercise.muscles));
  return [...new Set(targets)].filter((muscle) => !covered.has(muscle));
}

export function requireMuscleCoverage(
  targets: readonly Muscle[],
  candidates: readonly CatalogExercise[],
) {
  const missing = missingMuscles(targets, candidates);
  if (missing.length) {
    throw new Error(
      `No matching exercise for ${muscleNames(missing)} with the current equipment and limitations.`,
    );
  }
}

export const focusExerciseCount = (minutes: number) =>
  Math.min(6, Math.max(1, Math.floor((minutes - 3) / 5)));

/** Pick movements covering the most remaining targets, keeping catalogue order on ties. */
export function coverageExercises(
  targets: readonly Muscle[],
  candidates: readonly CatalogExercise[],
) {
  requireMuscleCoverage(targets, candidates);
  const pending = new Set(targets);
  const selected: CatalogExercise[] = [];
  while (pending.size) {
    const score = (exercise: CatalogExercise) =>
      exercise.muscles.filter((muscle) => pending.has(muscle)).length;
    const best = candidates.reduce((first, next) => (score(next) > score(first) ? next : first));
    selected.push(best);
    best.muscles.forEach((muscle) => pending.delete(muscle));
  }
  return selected;
}

export function planMuscles(plan: Plan) {
  const scheduled = new Set(plan.workouts.flatMap((workout) => workout.exerciseIds));
  return new Set(
    plan.exercises.flatMap((exercise) =>
      scheduled.has(exercise.id)
        ? (catalogExercise(exercise.catalogId ?? exercise.demo ?? '')?.muscles ?? [])
        : [],
    ),
  );
}
