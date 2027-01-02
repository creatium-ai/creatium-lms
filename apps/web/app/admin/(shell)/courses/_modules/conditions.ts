import { MAX_OPENING_CONDITIONS, type OpensWhen } from '@open-lms/contracts';
import type { DraftOpening } from './opening';
import type { Part, Parts } from './parts';

export const CONDITION_COPY = {
  legend: 'Opens after',
  add: 'Add a lesson to finish first',
  addMore: 'Add another',
  what: 'Lesson or module',
  choose: 'Choose one',
  percent: 'Score',
  anyScore: 'Any',
  remove: (place: number): string => `Remove condition ${place}`,
  match: 'How many of these',
  none: 'Save the course first. Then you can choose from its lessons.',
  whatNeeded: 'Choose a lesson or a module.',
  percentWrong: 'Use a whole number from 1 to 100.',
  removed: 'Removed from the course',
  gone: 'It was removed, so learners don’t wait for it.',
  hidden: 'It is hidden, so learners don’t wait for it.',
  noScore: 'It gives no score, so learners don’t wait for it.',
  passed: 'Learners who pass this lesson don’t need the score too.',
  finished: 'Finishing this lesson is enough, whatever the score.',
  letGo: 'No longer waits: the lesson was removed or hidden',
} as const;

export const MATCHES = [
  { value: 'all', label: 'All of these' },
  { value: 'any', label: 'Any of these' },
] as const;

type Condition = OpensWhen['conditions'][number];

/** What a condition names, by its kind and its id. */
export const valueOf = (condition: Condition): string =>
  'lesson' in condition ? `lesson:${condition.lesson}` : `module:${condition.module}`;

export const isFull = (rows: readonly ConditionRow[]): boolean =>
  rows.length >= MAX_OPENING_CONDITIONS;

/** One condition while someone fills it in. */
export interface ConditionRow {
  /** Tells it apart on the page. */
  key: number;
  /** What comes first, as `parts` names it. Empty until it is chosen. */
  what: string;
  percent: string;
}

export interface WhenValues {
  match: OpensWhen['match'];
  rows: readonly ConditionRow[];
}

export const whenValues = (when?: OpensWhen): WhenValues => ({
  match: when?.match ?? 'all',
  rows: (when?.conditions ?? []).map((condition, key) => ({
    key,
    what: valueOf(condition),
    percent: 'percent' in condition && condition.percent ? String(condition.percent) : '',
  })),
});

export const withRow = ({ match, rows }: WhenValues): WhenValues => ({
  match,
  rows: [...rows, { key: Math.max(-1, ...rows.map(({ key }) => key)) + 1, what: '', percent: '' }],
});

const WHOLE = /^\d{1,3}$/;
const isPercent = (typed: string): boolean =>
  WHOLE.test(typed) && Number(typed) >= 1 && Number(typed) <= 100;

/** What is wrong with a condition, and nothing when it can be saved. */
export function wrongIn({ what, percent }: ConditionRow): string | undefined {
  if (what === '') {
    return CONDITION_COPY.whatNeeded;
  }
  const typed = percent.trim();
  return typed === '' || isPercent(typed) ? undefined : CONDITION_COPY.percentWrong;
}

function conditionOf({ what, percent }: ConditionRow): Condition {
  const id = what.slice(what.indexOf(':') + 1);
  if (what.startsWith('module:')) {
    return { module: id };
  }
  return { lesson: id, ...(percent.trim() && { percent: Number(percent) }) };
}

export const whenOf = ({ match, rows }: WhenValues): OpensWhen | undefined =>
  rows.length > 0 ? { match, conditions: rows.map(conditionOf) } : undefined;

interface Opens {
  opens?: DraftOpening;
}
type Course = readonly (Opens & {
  id: string | null;
  items: readonly (Opens & { id: string | null })[];
})[];

const namedIn = ({ opens }: Opens): string[] => (opens?.when?.conditions ?? []).map(valueOf);

/**
 * Takes a new condition away when what it names was taken out before it was ever saved, here or by
 * somebody else. One that is stored stays, so that an author sees that it asks for nothing now.
 */
export function withKnown(now: Course, was: Course): <T extends Opens>(one: T) => T {
  const known = new Set([
    ...was.flatMap((module) => [module, ...module.items].flatMap(namedIn)),
    ...now.flatMap(({ id, items }) => [
      `module:${id}`,
      ...items.map((item) => `lesson:${item.id}`),
    ]),
  ]);
  return (one) => {
    if (!one.opens?.when) {
      return one;
    }
    const { when, ...date } = one.opens;
    const conditions = when.conditions.filter((condition) => known.has(valueOf(condition)));
    const left = conditions.length > 0 ? { when: { ...when, conditions } } : {};
    const opens = { ...date, ...left } as NonNullable<DraftOpening>;
    return { ...one, opens: Object.keys(opens).length > 0 ? opens : null };
  };
}

/** Why learners do not wait for it, or nothing when they do. */
export function whyIdle(part: Part | undefined, hasPercent: boolean): string | undefined {
  if (!part) {
    return CONDITION_COPY.gone;
  }
  if (part.hidden) {
    return CONDITION_COPY.hidden;
  }
  return hasPercent && !part.scored ? CONDITION_COPY.noScore : undefined;
}

/** What an author should know about a condition: that it does nothing, or what is enough. */
export function noteOn(part: Part | undefined, hasPercent: boolean): string | undefined {
  const idle = whyIdle(part, hasPercent);
  if (idle || !hasPercent) {
    return idle;
  }
  if (part?.finishIsEnough) {
    return CONDITION_COPY.finished;
  }
  return part?.passedOnce ? CONDITION_COPY.passed : undefined;
}

/** More names than this are counted, so that the line stays one. */
const NAMED = 2;

/** What something opens after, in a few words. Null when nothing it names is there any more. */
export function afterText({ match, conditions }: OpensWhen, parts: Parts): string | null {
  const named = conditions.flatMap((condition) => {
    const part = parts.get(valueOf(condition));
    const percent = 'percent' in condition ? condition.percent : undefined;
    if (!part || whyIdle(part, percent !== undefined)) {
      return [];
    }
    return [percent ? `${percent}% in ${part.title}` : part.title];
  });
  if (named.length > NAMED) {
    return `${match} of ${named.length} others`;
  }
  return named.length > 0 ? named.join(match === 'all' ? ' and ' : ' or ') : null;
}
