// The enrolment rule routes of the mock API: the same paths, statuses and error codes as the real
// one (apps/api/src/routes/enrolment-rules.ts). People who join a group or team after its rule was
// made are not enrolled here; no journey needs that.
import { randomUUID } from 'node:crypto';
import type {
  Course,
  DueDate,
  EnrolmentRule,
  EnrolmentRuleDryRun,
  EnrolmentRuleTarget,
  Person,
} from '@open-lms/contracts';
import { circleIn, courseIn, finishedIn, inCourse } from './after-course.ts';
import { failure, type Answer } from './answers.ts';
import { enrolled, type Enrolled } from './courses-data.ts';
import { dueProblem } from './due-body.ts';
import { lineOf } from './org-tree-read.ts';
import { treeNow } from './org-tree.ts';
import { groupsNow, peopleNow } from './people.ts';

/** People by where they belong, as a learning path has them too. */
type MemberTarget = Exclude<EnrolmentRuleTarget, { kind: 'course' }>;
type Covered = Pick<Person, 'id' | 'displayName' | 'email' | 'status'>;

/** What the rules of one organisation work on. The enrolments are the course routes' own. */
export interface RuleBook {
  token: string;
  courses: Course[];
  rules: EnrolmentRule[];
  enrolments: Enrolled[];
  /** Enrolments nothing but a rule holds. */
  byRule: Set<string>;
}

const CREATED = 201;
const NO_CONTENT = 204;

/** The target with its name, or null when there is no such group or unit. */
export function named(
  { token }: Pick<RuleBook, 'token'>,
  target: MemberTarget,
): Exclude<EnrolmentRule['target'], { kind: 'course' }> | null {
  if (target.kind === 'organisation') {
    return target;
  }
  const found =
    target.kind === 'group'
      ? groupsNow(token).find((group) => group.id === target.groupId)
      : treeNow(token).units.get(target.orgUnitId);
  return found ? { ...target, name: found.name } : null;
}

function everyoneIn(token: string, target: MemberTarget): Covered[] {
  if (target.kind === 'organisation') {
    return peopleNow(token);
  }
  if (target.kind === 'group') {
    const group = groupsNow(token).find((candidate) => candidate.id === target.groupId);
    const ids = new Set(group?.members.map((member) => member.personId));
    return peopleNow(token).filter((person) => ids.has(person.id));
  }
  const tree = treeNow(token);
  const isIn = (unitId: string): boolean =>
    target.includeDescendants
      ? lineOf(tree, unitId).some((unit) => unit.id === target.orgUnitId)
      : unitId === target.orgUnitId;
  const inIt = tree.members.filter(({ unitId }) => isIn(unitId)).map(({ person }) => person);
  return [...new Map(inIt.map((person) => [person.id, person])).values()];
}

const active = (people: Covered[]): Covered[] =>
  people.filter((person) => person.status !== 'deactivated');

export const covered = (token: string, target: MemberTarget): Covered[] =>
  active(everyoneIn(token, target));

/** Whoever a rule gives its course to now. */
export const coveredBy = (book: RuleBook, target: EnrolmentRuleTarget): Covered[] =>
  target.kind === 'course'
    ? active((target.enrolled ? inCourse : finishedIn)(book, target.afterCourseId))
    : covered(book.token, target);

/** True while a rule of the course covers the person, so they cannot be removed by hand. */
export const isCovered = (book: RuleBook, courseId: string, userId: string): boolean =>
  book.rules.some(
    (rule) =>
      rule.courseId === courseId &&
      coveredBy(book, rule.target).some((person) => person.id === userId),
  );

const isTarget = (target: EnrolmentRuleTarget | undefined): target is EnrolmentRuleTarget => {
  switch (target?.kind) {
    case 'group':
      return typeof target.groupId === 'string';
    case 'unit':
      return typeof target.orgUnitId === 'string' && typeof target.includeDescendants === 'boolean';
    case 'course':
      return typeof target.afterCourseId === 'string';
    default:
      return target?.kind === 'organisation';
  }
};

type Named = EnrolmentRule['target'];

function namedIn(book: RuleBook, target: EnrolmentRuleTarget): Named | null {
  if (target.kind !== 'course') {
    return named(book, target);
  }
  const first = courseIn(book, target.afterCourseId);
  return first ? { ...target, name: first.title } : null;
}

function withTarget(
  book: RuleBook,
  courseId: string,
  body: unknown,
  run: (target: Named) => Answer,
): Answer {
  const { target } = body as { target?: EnrolmentRuleTarget };
  if (!isTarget(target)) {
    return failure('validation_failed', [{ path: 'body.target', message: 'mock: bad target' }]);
  }
  const known = namedIn(book, target);
  return known ? (circleIn(book, courseId, known) ?? run(known)) : failure('not_found');
}

const holds = ({ enrolments }: RuleBook, courseId: string, userId: string): boolean =>
  enrolments.some(
    (row) => row.courseId === courseId && row.userId === userId && row.removedAt === null,
  );

const sameRule = (book: RuleBook, courseId: string, target: Named): EnrolmentRule | undefined =>
  book.rules.find(
    (rule) => rule.courseId === courseId && JSON.stringify(rule.target) === JSON.stringify(target),
  );

export function dryRun(book: RuleBook, courseId: string, body: unknown): Answer {
  return withTarget(book, courseId, body, (target) => {
    const people = coveredBy(book, target);
    const already = people.filter(({ id }) => holds(book, courseId, id)).length;
    const same = sameRule(book, courseId, target);
    const counts: EnrolmentRuleDryRun = {
      people: people.length,
      alreadyEnrolled: already,
      wouldEnrol: people.length - already,
      ...(same && { assigned: { due: same.due } }),
    };
    return { status: 200, body: counts };
  });
}

function giveTo(book: RuleBook, courseId: string, person: Covered): void {
  if (holds(book, courseId, person.id)) {
    return;
  }
  const known = book.enrolments.find(
    (row) => row.courseId === courseId && row.userId === person.id,
  );
  const row = known ?? enrolled(courseId, person, randomUUID());
  row.removedAt = null;
  if (!known) {
    book.enrolments.push(row);
  }
  book.byRule.add(row.enrolmentId);
}

export function createRule(book: RuleBook, courseId: string, body: unknown): Answer {
  const { due } = body as { due?: DueDate };
  const problem = due && dueProblem(due, true);
  return withTarget(book, courseId, body, (target) => {
    const same = sameRule(book, courseId, target);
    if (same && due && JSON.stringify(same.due) !== JSON.stringify(due)) {
      return failure('conflict');
    }
    if (same) {
      return { status: 200, body: { ...same, created: false } };
    }
    if (problem) {
      return problem;
    }
    const rule: EnrolmentRule = {
      id: randomUUID(),
      courseId,
      target,
      due: due ?? { kind: 'none' },
      createdAt: new Date().toISOString(),
    };
    book.rules.push(rule);
    coveredBy(book, target).forEach((person) => giveTo(book, courseId, person));
    return { status: CREATED, body: { ...rule, created: true } };
  });
}

export function deleteRule(book: RuleBook, courseId: string, ruleId: string | undefined): Answer {
  const at = book.rules.findIndex((rule) => rule.id === ruleId && rule.courseId === courseId);
  if (at === -1) {
    return failure('not_found');
  }
  book.rules.splice(at, 1);
  for (const row of book.enrolments) {
    const lost =
      row.courseId === courseId &&
      book.byRule.has(row.enrolmentId) &&
      !isCovered(book, courseId, row.userId);
    if (lost) {
      row.removedAt = new Date().toISOString();
      book.byRule.delete(row.enrolmentId);
    }
  }
  return { status: NO_CONTENT, body: null };
}
