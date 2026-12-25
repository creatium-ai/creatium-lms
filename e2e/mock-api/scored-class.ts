// Two courses with learners whose content reported a score, for the tests that ask for them.
import type { ReportedScore } from '@open-lms/contracts';
import { confirmed, COURSES, enrolled, notOpened, watched } from './courses-data.ts';
import type { Enrolled, Named } from './courses-data.ts';

const idOf = (prefix: string, index: number): string =>
  `${prefix}-4444-4444-8444-${String(index).padStart(12, '0')}`;

const score = (over: Partial<ReportedScore>): ReportedScore => ({
  item: null,
  scaled: null,
  raw: null,
  verdict: null,
  final: true,
  ...over,
});
const lesson = (index: number, title: string) => ({ id: idOf('77777777', index), title });

const PASSED = [score({ scaled: 0.85, verdict: 'passed' })];
/** A pass, a fail below zero, and extra credit that may still change. */
const THREE = [
  score({ item: lesson(1, 'Safety quiz'), scaled: 0.85, verdict: 'passed' }),
  score({ item: lesson(2, 'Ladder check'), scaled: -0.25, verdict: 'failed' }),
  score({ item: lesson(3, 'Final essay'), scaled: 1.05, final: false }),
];

/** More than a dialog has room for. */
export const MANY_SCORES = 20;
const MANY = Array.from({ length: MANY_SCORES }, (_, index) =>
  score({ item: lesson(index + 1, `Lesson ${index + 1}`), scaled: 0.9, verdict: 'passed' }),
);

const HALFWAY = 0.5;
const halfway = (row: Enrolled): Enrolled => watched(row, HALFWAY);
const DUE = '2027-01-15T23:59:59.999Z';
const halfwayAndDue = (row: Enrolled): Enrolled => ({ ...halfway(row), ownDueAt: DUE });
export const LONG_NAME = 'Wilhelmina Alexandra Montgomery-Fitzgerald';
const longNamed = (row: Enrolled): Enrolled => ({ ...halfway(row), displayName: LONG_NAME });

/** A package, with one person for each thing its content may have said. */
const ONE_LESSON = [
  [confirmed, PASSED],
  [halfwayAndDue, [score({ scaled: 0.4, verdict: 'failed' })]],
  [halfway, [score({ raw: 17, final: false })]],
  [confirmed, [score({ verdict: 'passed' })]],
  [longNamed, [score({ scaled: 0.55, verdict: 'failed', final: false })]],
  [notOpened, []],
] as const;
/** A course of modules: three scores, one, one that may still change, none, and many. */
const MODULES = [
  [halfway, THREE],
  [longNamed, THREE.slice(0, 1)],
  [
    confirmed,
    [score({ item: lesson(1, 'Safety quiz'), scaled: 0.3, verdict: 'failed', final: false })],
  ],
  [notOpened, []],
  [halfway, MANY],
] as const;

type Standing = readonly [(row: Enrolled) => Enrolled, readonly ReportedScore[]];

const classOf = (
  courseId: string,
  prefix: string,
  people: readonly Named[],
  standings: readonly Standing[],
): Enrolled[] =>
  standings.flatMap(([reached, scores], index) => {
    const person = people[index];
    const row = person && enrolled(courseId, person, idOf(prefix, index));
    return row ? [{ ...reached(row), scores: [...scores] }] : [];
  });

export const scoredClasses = (people: readonly Named[]): Enrolled[] => [
  ...classOf(COURSES.packaged, '44444451', people, ONE_LESSON),
  ...classOf(COURSES.manyModules, '44444452', people, MODULES),
];
