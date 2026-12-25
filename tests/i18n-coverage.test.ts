import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  buildPlan,
  describeBuiltinPlan,
  describeBuiltinProgression,
} from '../src/lib/builtin-planner';
import { exerciseCatalog } from '../src/lib/exercise-catalog';
import { translate } from '../src/lib/i18n';
import { classicPlan, INJURY_AREAS, type Plan, type Profile } from '../src/lib/plan';
import zhCN from '../src/locales/zh-CN';

/**
 * Guards against English leaking into the Chinese UI.
 *
 * 1. Every string literal that can reach t() as a value (direct argument,
 *    ternary branch, ?? / || fallback, or array element indexed later) must
 *    have a zh-CN dictionary entry. Comparison operands inside the t(...)
 *    argument (e.g. t(mode === 'login' ? 'Log in' : 'Register')) are not
 *    values and are ignored. Template literals with interpolation
 *    (t(`Workout ${type}`)) cannot be checked statically; the runtime
 *    assertions below cover the plan strings they produce.
 * 2. The classic plan, built-in plans for representative profiles, and the
 *    whole exercise catalogue must render in Chinese: translate() must not
 *    fall back to the English original for any plan text field.
 *
 * Known limits (dictionary lookup cannot cover these; they need code or
 * data changes, not dictionary entries):
 * - A built-in plan's stored summary/progression are composed English
 *   sentences with numbers baked in. The UI re-renders them through
 *   describeBuiltinPlan/describeBuiltinProgression with t() in Chinese, so
 *   those renderers are asserted below instead of the stored strings.
 * - AI-generated and imported-library plan text is free text; it is handled
 *   by the plan-copy translation feature, not this dictionary.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');

// Literals allowed to have no dictionary entry, with the reason.
const WHITELIST = new Map<string, string>([
  ['', 'empty fallback for a missing tab label (App.tsx); renders as nothing'],
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'locales' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Collect string literals that can be the value passed to t(). */
function collectValues(node: ts.Node, out: string[]): void {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    out.push(node.text);
  } else if (ts.isConditionalExpression(node)) {
    collectValues(node.whenTrue, out);
    collectValues(node.whenFalse, out);
  } else if (ts.isParenthesizedExpression(node)) {
    collectValues(node.expression, out);
  } else if (
    ts.isBinaryExpression(node) &&
    (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    collectValues(node.left, out);
    collectValues(node.right, out);
  } else if (ts.isArrayLiteralExpression(node)) {
    node.elements.forEach((element) => collectValues(element, out));
  } else if (ts.isElementAccessExpression(node)) {
    collectValues(node.expression, out);
  }
}

function tLiterals(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of sourceFiles(srcDir)) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 't' &&
        node.arguments.length > 0
      ) {
        const values: string[] = [];
        collectValues(node.arguments[0], values);
        const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        for (const value of values) {
          const locations = found.get(value) ?? [];
          locations.push(`${relative(root, file)}:${line}`);
          found.set(value, locations);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

const zh = (message: string, values?: Record<string, string | number>) =>
  translate('zh-CN', message, values);

function expectTranslated(text: string, label: string) {
  expect(zh(text), `${label}: ${JSON.stringify(text)}`).not.toBe(text);
}

function expectPlanTextTranslated(plan: Plan, label: string) {
  expectTranslated(plan.title, `${label} title`);
  plan.warmup.forEach((item, i) => expectTranslated(item, `${label} warmup[${i}]`));
  plan.safety.forEach((item, i) => expectTranslated(item, `${label} safety[${i}]`));
  expectTranslated(plan.checkInLabel, `${label} checkInLabel`);
  for (const workout of plan.workouts) {
    expectTranslated(workout.name, `${label} workout name`);
    if (workout.focus) expectTranslated(workout.focus, `${label} workout focus`);
  }
  for (const exercise of plan.exercises) {
    expectTranslated(exercise.name, `${label} exercise name`);
    expectTranslated(exercise.group, `${label} exercise group`);
    expectTranslated(exercise.equipment, `${label} exercise equipment`);
    expectTranslated(exercise.cue, `${label} exercise cue`);
    exercise.steps.forEach((step, i) =>
      expectTranslated(step, `${label} ${exercise.id} step ${i}`),
    );
    expectTranslated(exercise.avoid, `${label} exercise avoid`);
    if (exercise.swap) expectTranslated(exercise.swap, `${label} exercise swap`);
  }
}

const profile = (over: Partial<Profile> = {}): Profile => ({
  experience: 'new',
  goals: [],
  injuries: [],
  equipment: ['dumbbells', 'bench', 'incline-bench', 'chair', 'wall', 'support', 'mat'],
  days: [1, 3, 5],
  minutes: 30,
  ...over,
});

describe('zh-CN dictionary coverage', () => {
  it('has an entry for every t() string literal in src', () => {
    const missing = [...tLiterals().entries()]
      .filter(([text]) => !Object.hasOwn(zhCN, text) && !WHITELIST.has(text))
      // Already-Chinese literals need no entry.
      .filter(([text]) => !/[㐀-鿿]/.test(text))
      .map(([text, locations]) => `${JSON.stringify(text)} (${locations.join(', ')})`);
    expect(missing).toEqual([]);
  });

  it('translates every classic plan text field', () => {
    const plan = classicPlan();
    expectTranslated(plan.summary, 'classic summary');
    expectTranslated(plan.progression, 'classic progression');
    expectPlanTextTranslated(plan, 'classic');
  });

  it('translates built-in plan text for representative profiles', () => {
    const profiles: [string, Profile][] = [
      ['default', profile()],
      ['muscle, 4 days', profile({ goals: ['Build muscle'], days: [1, 2, 4, 5], minutes: 60 })],
      ['one day, no equipment', profile({ days: [2], minutes: 15, equipment: [] })],
      ['target muscles', profile({ targetMuscles: ['chest', 'back', 'quadriceps'], minutes: 45 })],
      [
        'several injuries',
        profile({
          injuries: [{ area: 'Lower back' }, { area: 'Knee' }, { area: 'Shoulder' }],
        }),
      ],
      // Each single injury area exercises its safety note and check-in label.
      ...INJURY_AREAS.map(
        (area) => [`injury: ${area}`, profile({ injuries: [{ area }] })] as [string, Profile],
      ),
    ];
    for (const [label, p] of profiles) expectPlanTextTranslated(buildPlan(p), `builtin ${label}`);
  });

  it('renders the built-in summary and progression in Chinese', () => {
    const goalSets = [
      [],
      ['Build muscle'],
      ['Get stronger'],
      ['Move without pain'],
      ['Better balance and mobility'],
      ['Lose fat'],
    ];
    const injurySets = [[], [{ area: 'Knee' }], [{ area: 'Lower back' }, { area: 'Wrist / hand' }]];
    for (const goals of goalSets)
      for (const injuries of injurySets)
        for (const days of [[1], [1, 3, 5]]) {
          const summary = describeBuiltinPlan(profile({ goals, injuries }), days, zh);
          expect(
            summary,
            `summary for ${goals}/${injuries.map((i) => i.area)}/${days}`,
          ).not.toMatch(/[A-Za-z]{2,}/);
        }
    for (const sets of [
      { start: 1, max: 2 },
      { start: 1, max: 3 },
      { start: 2, max: 3 },
    ])
      expect(describeBuiltinProgression(sets, zh)).not.toMatch(/[A-Za-z]{2,}/);
  });

  it('translates every exercise catalogue text field', () => {
    for (const exercise of exerciseCatalog) {
      expectTranslated(exercise.name, `catalog ${exercise.id} name`);
      expectTranslated(exercise.group, `catalog ${exercise.id} group`);
      expectTranslated(exercise.equipment, `catalog ${exercise.id} equipment`);
      expectTranslated(exercise.cue, `catalog ${exercise.id} cue`);
      exercise.steps.forEach((step, i) =>
        expectTranslated(step, `catalog ${exercise.id} step ${i}`),
      );
      expectTranslated(exercise.avoid, `catalog ${exercise.id} avoid`);
      if (exercise.swap) expectTranslated(exercise.swap, `catalog ${exercise.id} swap`);
    }
  });
});
