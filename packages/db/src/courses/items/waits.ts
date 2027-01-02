import { enoughOf, type Sets } from '../scorm/enough.js';
import type { OrderedLesson } from '../scorm/order.js';
import type { LessonBefore } from './in-order.js';
import type { Unmet, Waits } from './opens-when.js';

function wordsOf({ title, isModule, percent }: Unmet): string {
  const name = `"${title}"`;
  if (percent !== null) {
    return `you score at least ${percent}% in ${name}`;
  }
  return isModule ? `you finish the module ${name}` : `you finish ${name}`;
}

function sentenceOf({ match, unmet }: Waits, alone: boolean): string {
  const words = unmet.map(wordsOf);
  if (match === 'all' || words.length === 1) {
    return words.join(' and ');
  }
  return alone ? words.join(' or ') : `(${words.join(' or ')})`;
}

/** The lessons that are enough, all of one set, or every one of them where there is no choice. */
function setsOf(waits: readonly Waits[]): Sets {
  const each = waits.map(({ match, unmet }) => {
    const parts = unmet.map(({ ids }) => [ids]);
    return enoughOf(parts, match === 'any' ? 1 : parts.length);
  });
  return enoughOf(each, each.length);
}

function beforeOf(waits: readonly Waits[], withChoice: boolean): LessonBefore {
  const all = waits.flatMap(({ unmet }) => unmet);
  const alternatives = [...new Set(all.flatMap(({ ids }) => ids))];
  const [first] = all;
  const before = { id: alternatives[0], title: first.title, alternatives };
  // One lesson to finish is said as in a course that opens in order.
  const isPlain = all.length === 1 && !first.isModule && first.percent === null;
  const sets = withChoice ? setsOf(waits) : [];
  return {
    ...before,
    ...(!isPlain && {
      condition: waits.map((one) => sentenceOf(one, waits.length === 1)).join(' and '),
    }),
    ...(sets.length > 1 && { enough: sets }),
  };
}

const conditionOf = ({ title, condition }: LessonBefore): string =>
  condition ?? `you finish "${title}"`;

/** What a lesson waits for because of its package, and because of its author. */
function bothOf(rule: LessonBefore, own: LessonBefore): LessonBefore {
  // Closed for good by its package, so nothing else would open it.
  if (rule.alternatives?.length === 0) {
    return rule;
  }
  const ids = [rule, own].flatMap(({ id, alternatives }) => alternatives ?? [id]);
  return {
    ...{ id: rule.id, title: rule.title },
    condition: `${conditionOf(rule)} and ${conditionOf(own)}`,
    alternatives: [...new Set(ids)],
  };
}

/** Adds what the author of each lesson asks for to what its package does. */
export function applyWaits(
  lessons: readonly OrderedLesson[],
  waiting: Map<string, LessonBefore>,
  withChoice = false,
): Map<string, LessonBefore> {
  for (const { id, waits } of lessons) {
    if (waits) {
      const own = beforeOf(waits, withChoice);
      const rule = waiting.get(id);
      waiting.set(id, rule ? bothOf(rule, own) : own);
    }
  }
  return waiting;
}

/** The lessons whose score is still too low for another one: done or not, a better try opens it. */
export const toScoreAgain = (lessons: readonly OrderedLesson[]): ReadonlySet<string> =>
  new Set(
    lessons
      .flatMap(({ waits }) => waits ?? [])
      .flatMap(({ unmet }) => unmet.filter(({ percent }) => percent !== null))
      .flatMap(({ ids }) => ids),
  );
