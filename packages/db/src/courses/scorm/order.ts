import { and, eq, sql } from 'drizzle-orm';
import { attempts, courseItems, scormAttempts, scormPackages } from '../../schema.js';
import { notDeletedIn } from '../not-deleted.js';
import type { LessonBefore, LessonInOrder } from '../items/in-order.js';
import { isForThem } from '../items/for-people.js';
import { type Waits, waitsFor } from '../items/opens-when.js';
import { type RulesIn } from '../items/rules-in.js';
import { THE_ITEM } from '../items/shown.js';
import { enoughOf, type Sets } from './enough.js';

// A small data-only tree. Identifiers stay local to the upload even when copied to a new course.
type Rule = { id: string; status?: string } | { not: Rule } | { minimum: number; of: Rule[] };
export interface ScormOrder {
  identifier: string;
  note?: string;
  rule?: Rule;
}

export const currentPackage = and(
  eq(courseItems.kind, 'scorm'),
  eq(scormPackages.organisationId, courseItems.organisationId),
  eq(scormPackages.courseId, courseItems.courseId),
  eq(scormPackages.itemId, courseItems.id),
  sql`${scormPackages.version} = (select max(p.version) from scorm_packages p join courses c on c.id=p.course_id
 where ${notDeletedIn('c')} and p.item_id = ${courseItems.id} and p.organisation_id = ${courseItems.organisationId})`,
);
export const ownRun = and(
  eq(scormAttempts.attemptId, attempts.id),
  eq(scormAttempts.organisationId, courseItems.organisationId),
);

const E = sql`enrolments`;

/** What the order is found from. What the course has no rule for is not asked about. */
export const orderColumns = ({ waits, people }: RulesIn = { waits: true, people: true }) => ({
  order: scormPackages.lessonOrder,
  upload: scormPackages.storagePrefix,
  waits: waits ? waitsFor(THE_ITEM, E) : sql<Waits[] | null>`null::jsonb`,
  others: people ? sql<boolean>`not ${isForThem(THE_ITEM, E)}` : sql<boolean>`false`,
  status: sql<string | null>`coalesce(nullif(${scormAttempts.success},'unknown'),
 case when ${attempts.completedAt} is not null then 'completed' end,
 ${scormAttempts.live}->>'lessonStatus',${scormAttempts.base}->>'lessonStatus')`,
});

export interface OrderedLesson extends LessonInOrder {
  order: ScormOrder | null;
  upload: string | null;
  status: string | null;
  /** What its author wants done first and is not. Null or left out: nothing. */
  waits?: Waits[] | null;
  /** It is for other people, so this learner never does it. */
  others?: boolean;
  /** Somebody marked it as completed by hand. */
  marked: boolean;
}
interface Answer {
  met: boolean;
  words: string;
  ids: string[];
  /** Only asked for in a preview, of a rule that is not met. */
  enough: () => Sets;
  closed?: string;
}
type Members = Map<string, OrderedLesson>;
interface UploadLessons {
  members: Members;
  lessons: OrderedLesson[];
}

function description(title: string, status: string | undefined, negative: boolean) {
  if (!status) {
    return negative ? 'you have yet to pass or complete ' + title : 'you pass or complete ' + title;
  }
  if (status === 'passed') {
    return negative ? 'you have yet to pass ' + title : 'you pass ' + title;
  }
  return title + (negative ? ' does not have' : ' has') + ' the status "' + status + '"';
}

/** A mark completes a lesson whatever its package said last. It never says that somebody passed. */
function statusOf({ status, state, marked }: OrderedLesson): string {
  if (marked && status !== 'passed') {
    return 'completed';
  }
  return status ?? (state === 'completed' ? 'completed' : 'not attempted');
}

function leaf(
  rule: Extract<Rule, { id: string }>,
  members: Members,
  negative = false,
): Answer | undefined {
  const lesson = members.get(rule.id);
  if (!lesson) {
    return;
  }
  const status = statusOf(lesson);
  const title = '"' + lesson.title + '"';
  const met = rule.status ? status === rule.status : ['passed', 'completed'].includes(status);
  const words = description(title, rule.status, negative);
  const closed = negative && !rule.status && met ? 'You already completed ' + title : undefined;
  return {
    met: negative ? !met : met,
    words,
    ids: [lesson.id],
    enough: () => [[lesson.id]],
    closed,
  };
}

function wording(answers: Answer[], minimum: number) {
  const words = answers.map((a) => a.words);
  if (words.length === 1) {
    return words[0];
  }
  if (minimum === 1) {
    return '(' + words.join(' or ') + ')';
  }
  if (minimum === answers.length) {
    return '(' + words.join(' and ') + ')';
  }
  return 'at least ' + minimum + ' of these are true (' + words.join(', ') + ')';
}

// A removed or replaced member is waived, even under negation.
function evaluate(rule: Rule, members: Members, negative = false): Answer | undefined {
  if ('id' in rule) {
    return leaf(rule, members, negative);
  }
  if ('not' in rule) {
    return evaluate(rule.not, members, !negative);
  }
  const answers = rule.of.flatMap((child) => evaluate(child, members, negative) ?? []);
  // Fewer than n matches means at least length - n + 1 non-matches. This counts the waived ones too,
  // so that ~(A & B) and ~A | ~B stay the same rule without A.
  const needed = negative ? rule.of.length - rule.minimum + 1 : rule.minimum;
  const minimum = needed - (rule.of.length - answers.length);
  return minimum < 1 ? undefined : threshold(answers, minimum);
}

function threshold(answers: Answer[], minimum: number): Answer {
  const possible = answers.filter((a) => !a.closed);
  const closed = answers.find((a) => a.closed);
  if (possible.length < minimum && closed) {
    return closed;
  }
  const count = possible.filter((a) => a.met).length;
  const met = count >= minimum;
  const same = possible.filter((a) => a.met === met);
  const enough = () =>
    enoughOf(
      same.map((a) => a.enough()),
      minimum - count,
    );
  return { met, words: wording(possible, minimum), ids: same.flatMap((a) => a.ids), enough };
}

/** What is enough, unless every lesson is needed: `alternatives` says that already. */
function choiceOf({ enough }: Answer): Pick<LessonBefore, 'enough'> {
  const sets = enough();
  return sets.length > 1 ? { enough: sets } : {};
}

function beforeOf(answer: Answer, title: string, withChoice: boolean): LessonBefore {
  const { ids, closed, words } = answer;
  const before = { id: ids[0], title };
  if (closed) {
    return { ...before, condition: closed, alternatives: [] };
  }
  const choice = withChoice ? choiceOf(answer) : {};
  return { ...before, condition: words, alternatives: ids, ...choice };
}

function check(
  { members, lessons }: UploadLessons,
  waiting: Map<string, LessonBefore>,
  withChoice: boolean,
) {
  const titles = new Map([...members.values()].map((item) => [item.id, item.title]));
  for (const { id, state, order } of lessons) {
    if (state !== 'not_started' || !order?.rule) {
      continue;
    }
    const answer = evaluate(order.rule, members);
    if (!answer || answer.met) {
      continue;
    }
    const title = titles.get(answer.ids[0]);
    if (title !== undefined) {
      waiting.set(id, beforeOf(answer, title, withChoice));
    }
  }
}

export function applyOrders(
  lessons: OrderedLesson[],
  waiting: Map<string, LessonBefore>,
  withChoice = false,
) {
  const uploads = new Map<string, UploadLessons>();
  for (const lesson of lessons) {
    const { upload, order } = lesson;
    if (!upload || !order) {
      continue;
    }
    const group: UploadLessons = uploads.get(upload) ?? { members: new Map(), lessons: [] };
    // Identifier lookup keeps the last member. Every lesson still has its own rule to check.
    // One for other people is waived, as a removed one is: nobody waits for what they cannot do.
    if (!lesson.others) {
      group.members.set(order.identifier, lesson);
    }
    group.lessons.push(lesson);
    uploads.set(upload, group);
  }
  for (const group of uploads.values()) {
    check(group, waiting, withChoice);
  }
  return waiting;
}
