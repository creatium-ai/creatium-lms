import type { MyItem } from '../../_api/my-outline';
import { opensAfterIn } from '../_course/outline-model';

type Before = NonNullable<MyItem['opensAfter']>;
type Turns = Map<string, Before>;

const waysOf = ({ id, alternatives = [id], enough = [alternatives] }: Before) => enough;

const isMet = (rule: Before, done: ReadonlySet<string>): boolean =>
  waysOf(rule).some((all) => all.length > 0 && all.every((lesson) => done.has(lesson)));

interface Way {
  all: string[];
  left: string[];
}

const isPartOf = (part: string[], whole: string[]) => part.every((one) => whole.includes(one));

/** Whether what was done since made `other` the shorter way. One that always was does not count. */
const isShorterNow = (other: Way, way: Way): boolean =>
  other.left.length < way.left.length &&
  isPartOf(other.left, way.left) &&
  !isPartOf(other.all, way.all);

/** What is still to be done for a rule, without the ways that a finished lesson made pointless. */
function leftOf(rule: Before, done: ReadonlySet<string>): string[] {
  const ways = waysOf(rule).map((all) => ({ all, left: all.filter((one) => !done.has(one)) }));
  return ways
    .filter((way) => !ways.some((other) => isShorterNow(other, way)))
    .flatMap(({ left }) => left);
}

/**
 * The rules of packages that are still to be met. A rule asks for a result, which nobody keeps in
 * a preview, so it is met once the lessons it waits for are done. With none to wait for, the lesson
 * is closed for good.
 */
function rulesLeft(items: readonly MyItem[]): Turns {
  const done = new Set(items.filter(({ state }) => state === 'completed').map(({ id }) => id));
  const left: Turns = new Map();
  for (const { id, state, opensAfter } of items) {
    if (opensAfter && state === 'not_started' && !isMet(opensAfter, done)) {
      left.set(id, opensAfter);
    }
  }
  return left;
}

/** Whether something is open that a required lesson still needs, directly or through others. */
function canGoOn(items: readonly MyItem[], order: Turns, rules: Turns): boolean {
  const toDo = items.filter(({ state }) => state !== 'completed');
  const done = new Set(items.filter(({ state }) => state === 'completed').map(({ id }) => id));
  const needed = new Set(toDo.filter(({ optional }) => !optional).map(({ id }) => id));
  // A set also goes through what is added on the way.
  for (const id of needed) {
    const rule = rules.get(id);
    (rule ? leftOf(rule, done) : []).forEach((before) => needed.add(before));
  }
  return toDo.some(({ id }) => needed.has(id) && !order.has(id) && !rules.has(id));
}

function bothOf(before: Before, rule: Before): Before {
  const title = `"${before.title}"`;
  const asksToFinish = [`you pass ${title}`, `you pass or complete ${title}`];
  // The rule already asks for this lesson, so it is not named twice.
  if (rule.id === before.id && asksToFinish.includes(rule.condition ?? '')) {
    return rule;
  }
  // What is enough for the rule alone is not enough for both, so it stays out.
  return {
    ...before,
    condition: `you finish ${title} and ${rule.condition}`,
    alternatives: [...new Set([before.id, ...(rule.alternatives ?? [])])],
  };
}

/** What each lesson waits for: the server's rule (packages/db, in-order.ts) for this tab. */
export function turnsIn(items: readonly MyItem[], inOrder: boolean): Turns {
  const rules = rulesLeft(items);
  if (!inOrder) {
    return rules;
  }
  // Nobody waits for a lesson that is closed for good.
  const order = opensAfterIn(items.filter(({ id }) => rules.get(id)?.alternatives?.length !== 0));
  // The order gives way when it would leave nothing to go on with.
  if (!canGoOn(items, order, rules)) {
    return rules;
  }
  const turns = new Map(rules);
  for (const [id, before] of order) {
    const rule = rules.get(id);
    turns.set(id, rule ? bothOf(before, rule) : before);
  }
  return turns;
}
