import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { personInScope, type UnitScope } from '../unit-scope.js';
import { courseInScope } from './course-scope.js';
import { dueOfEnrolment, isLate } from './due.js';
import {
  beyond,
  beyondMine,
  enrolledAtText,
  progressOf,
  type EnrolmentKey,
  type EnrolmentProgress,
  type MyCoursesKey,
} from './enrolment-page.js';
import { standsAs, type LearnerStatus } from './learner-status.js';
import { markedByName } from './mark-read.js';
import {
  currentAttempt,
  itemCounts,
  toMyCourse,
  visibleTo,
  accessOfEnrolment,
  type Learner,
  type MyCourse,
} from './my-course.js';
import { toPage, type Page } from './paging.js';

const { attempts, courses, enrolments, users } = schema;

export interface MyCoursesRequest extends Learner {
  after?: MyCoursesKey;
  limit: number;
}

/** One row per enrolment. Retries count once and completion takes precedence. */
export async function summariseMyCourses(db: Database, learner: Learner) {
  const [counts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      completed: sql<number>`count(${enrolments.completedAt})::int`,
      inProgress: sql<number>`count(*) filter (where ${enrolments.completedAt} is null and exists (select 1 from ${attempts} where ${attempts.enrolmentId} = ${enrolments.id}))::int`,
    })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(visibleTo(learner));
  const { total, completed, inProgress } = counts!;
  return { total, completed, inProgress, notStarted: total - completed - inProgress };
}

/**
 * The person's standing enrolments: what they can open, and what they completed. The late ones come
 * first, so they are on the first page however many there are, and each part is newest first.
 */
export async function listMyCourses(
  db: Database,
  request: MyCoursesRequest,
): Promise<Page<MyCourse, MyCoursesKey>> {
  const rows = await db
    .select({
      enrolment: enrolments,
      course: courses,
      attempt: attempts,
      itemCounts,
      due: dueOfEnrolment,
      access: accessOfEnrolment,
      at: enrolledAtText,
    })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(attempts, currentAttempt)
    .where(and(visibleTo(request), beyondMine(request.after)))
    .orderBy(desc(isLate), desc(enrolments.createdAt), desc(enrolments.id))
    .limit(request.limit + 1);
  const page = toPage(rows, request.limit, ({ at, enrolment, due }) => ({
    late: due?.overdue ?? false,
    at,
    id: enrolment.id,
  }));
  const items = page.items.map(toMyCourse);
  return { items, next: page.next };
}

export interface LearnerProgress extends EnrolmentProgress {
  userId: string;
  displayName: string | null;
  /** Only for someone without a name. */
  email: string | null;
  /** Their account is, whatever they did in the course. */
  deactivated: boolean;
  /** False while only a rule or a learning path keeps them enrolled. */
  byHand: boolean;
  /** The due date given to this person alone. A rule can make `dueAt` earlier. */
  ownDueAt: Date | null;
  endsAt: Date | null;
}

export interface CourseLearnersRequest {
  scope: UnitScope;
  courseId: string;
  /** Everyone without it. */
  status?: LearnerStatus;
  after?: EnrolmentKey;
  limit: number;
}

async function covers(db: Database, scope: UnitScope, courseId: string): Promise<boolean> {
  const [course] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.organisationId, scope.organisationId),
        courseInScope(scope, courses.id),
      ),
    );
  return course !== undefined;
}

const oldestFirst = [asc(enrolments.createdAt), asc(enrolments.id)];

/**
 * Which enrolments are on the page, before anything is looked up about them. In one step with the
 * rest, Postgres looks up everyone in the course first when it has no figures about the table yet,
 * such as right after many people were added.
 */
const pageOfCourse = (
  db: Database,
  { scope, courseId, status, after, limit }: CourseLearnersRequest,
) =>
  db
    .select({ id: enrolments.id })
    .from(enrolments)
    .where(
      and(
        eq(enrolments.courseId, courseId),
        eq(enrolments.organisationId, scope.organisationId),
        personInScope(scope, enrolments.userId),
        standsAs(status),
        beyond(after, '>'),
      ),
    )
    .orderBy(...oldestFirst)
    .limit(limit + 1)
    .as('page');

/** `currentAttempt`, looked up for one enrolment at a time and never by reading every attempt. */
const newestAttempt = (db: Database) =>
  db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.enrolmentId, enrolments.id), isNull(attempts.itemId)))
    .orderBy(desc(attempts.number))
    .limit(1)
    .as('newest');

/** Everyone in scope ever enrolled, or those who stand as asked, oldest first. Undefined when the scope has no such course. */
export async function listCourseLearners(
  db: Database,
  request: CourseLearnersRequest,
): Promise<Page<LearnerProgress, EnrolmentKey> | undefined> {
  if (!(await covers(db, request.scope, request.courseId))) {
    return undefined;
  }
  const onPage = pageOfCourse(db, request);
  const newest = newestAttempt(db);
  const rows = await db
    .select({
      enrolment: enrolments,
      displayName: users.displayName,
      email: sql<string | null>`case when ${users.displayName} is null then ${users.email} end`,
      deactivated: sql<boolean>`${users.status} = 'deactivated'`,
      attempt: attempts,
      due: dueOfEnrolment,
      markedByName,
      at: enrolledAtText,
    })
    .from(onPage)
    .innerJoin(enrolments, eq(enrolments.id, onPage.id))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .leftJoinLateral(newest, sql`true`)
    .leftJoin(attempts, eq(attempts.id, newest.id))
    .orderBy(...oldestFirst);
  const page = toPage(rows, request.limit, (row) => ({ at: row.at, id: row.enrolment.id }));
  const items = page.items.map((row) => ({
    ...progressOf(row),
    userId: row.enrolment.userId,
    displayName: row.displayName,
    email: row.email,
    deactivated: row.deactivated,
    byHand: row.enrolment.byHand,
    ownDueAt: row.enrolment.dueAt,
    endsAt: row.enrolment.removedAt ? null : row.enrolment.endsAt,
  }));
  return { items, next: page.next };
}
