import { and, eq, sql } from 'drizzle-orm';
import { attempts, courseItems, scormAttempts, scormPackages } from '../../schema.js';
import { notDeletedIn } from '../not-deleted.js';
import type { LessonBefore, LessonInOrder } from '../items/in-order.js';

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

export const orderColumns = {
  order: scormPackages.lessonOrder,
  upload: scormPackages.storagePrefix,
  status: sql<string | null>`coalesce(nullif(${scormAttempts.success},'unknown'),
 ${scormAttempts.live}->>'lessonStatus',${scormAttempts.base}->>'lessonStatus')`,
};

export interface OrderedLesson extends LessonInOrder {
  order: ScormOrder | null;
  upload: string | null;
  status: string | null;
}
interface Answer {
  met: boolean;
  words: string;
  ids: string[];
}
type Members = Map<string, OrderedLesson>;

function description(title: string, status: string | undefined, negative: boolean) {
  if (!status) {
    return negative ? 'you have yet to pass or complete ' + title : 'you pass or complete ' + title;
  }
  if (status === 'passed') {
    return negative ? 'you have yet to pass ' + title : 'you pass ' + title;
  }
  return title + (negative ? ' does not have' : ' has') + ' the status "' + status + '"';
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
  const status = lesson.status ?? (lesson.state === 'completed' ? 'completed' : 'not attempted');
  const title = '"' + lesson.title + '"';
  const met = rule.status ? status === rule.status : ['passed', 'completed'].includes(status);
  const words = description(title, rule.status, negative);
  return { met: negative ? !met : met, words, ids: [lesson.id] };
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
function evaluate(rule: Rule, members: Members): Answer | undefined {
  if ('id' in rule) {
    return leaf(rule, members);
  }
  if ('not' in rule) {
    if ('id' in rule.not) {
      return leaf(rule.not, members, true);
    }
    const answer = evaluate(rule.not, members);
    return (
      answer && {
        ...answer,
        met: !answer.met,
        words: 'the following is false (' + answer.words + ')',
      }
    );
  }
  const answers = rule.of.flatMap((child) => evaluate(child, members) ?? []);
  const minimum = rule.minimum - (rule.of.length - answers.length);
  if (minimum < 1) {
    return;
  }
  const met = answers.filter((a) => a.met).length >= minimum;
  const ids = answers.filter((a) => a.met === met).flatMap((a) => a.ids);
  return { met, words: wording(answers, minimum), ids };
}

function check(members: Members, waiting: Map<string, LessonBefore>) {
  for (const { id, state, order } of members.values()) {
    if (state !== 'not_started' || !order?.rule) {
      continue;
    }
    const answer = evaluate(order.rule, members);
    if (!answer || answer.met) {
      continue;
    }
    const before = waiting.get(id);
    const title = before ? 'you finish "' + before.title + '" and ' + answer.words : answer.words;
    const alternatives = before ? [before.id, ...answer.ids] : answer.ids;
    waiting.set(id, { id: alternatives[0], title, alternatives });
  }
}

export function applyOrders(lessons: OrderedLesson[], waiting: Map<string, LessonBefore>) {
  const uploads = new Map<string, Members>();
  for (const lesson of lessons) {
    const { upload, order } = lesson;
    if (!upload || !order) {
      continue;
    }
    const members = uploads.get(upload) ?? new Map<string, OrderedLesson>();
    members.set(order.identifier, lesson);
    uploads.set(upload, members);
  }
  for (const members of uploads.values()) {
    check(members, waiting);
  }
  return waiting;
}
