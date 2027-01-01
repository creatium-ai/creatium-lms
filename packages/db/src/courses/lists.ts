import { and, asc, desc, eq, sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { countedAs, figuresOf, type CourseFigures } from './counted-as.js';
import { courseInScope, enrolledAmong, type Among } from './course-scope.js';
import { dueOfEnrolment, isLateAt, pathDayOfEnrolment } from './due.js';
import {
  beyond,
  beyondMine,
  enrolledAtText,
  type EnrolmentKey,
  type MyCoursesKey,
} from './enrolment-page.js';
import { learnerRows, toLearner, type LearnerProgress } from './learner-rows.js';
import { standsAs, type LearnerStatus } from './learner-status.js';
import {
  currentAttempt,
  itemCounts,
  toMyCourse,
  visibleTo,
  accessOfEnrolment,
  type Learner,
  type MyCourse,
} from './my-course.js';
import { notDeleted } from './not-deleted.js';
import { toPage, type Page } from './paging.js';
import { timeText } from './raw.js';

const { attempts, courses, enrolments } = schema;

export interface MyCoursesRequest extends Learner {
  after?: MyCoursesKey;
  includePathDates?: boolean;
  limit: number;
}

/** What the person's courses add up to. Retries count once. */
export async function summariseMyCourses(db: Database, learner: Learner): Promise<CourseFigures> {
  const rows = await db
    .select({ countedAs })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(visibleTo(learner));
  return figuresOf(rows);
}

/**
 * The person's standing enrolments: what they can open, and what they completed. The late ones come
 * first, so they are on the first page however many there are, and each part is newest first.
 */
export async function listMyCourses(
  db: Database,
  request: MyCoursesRequest,
): Promise<Page<MyCourse, MyCoursesKey>> {
  // Only sort by the old clock. Visibility, access and displayed deadlines always use live data.
  const clock = request.after?.asOf ? sql`${request.after.asOf}::timestamptz` : sql`now()`;
  const late = isLateAt(clock);
  const rows = await db
    .select({
      enrolment: enrolments,
      course: courses,
      attempt: attempts,
      itemCounts,
      due: dueOfEnrolment,
      pathDay: request.includePathDates ? pathDayOfEnrolment : sql<null>`null`,
      access: accessOfEnrolment,
      countedAs,
      at: enrolledAtText,
      asOf: timeText(clock),
      late,
    })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(attempts, currentAttempt)
    .where(and(visibleTo(request), beyondMine(request.after, late)))
    .orderBy(desc(late), desc(enrolments.createdAt), desc(enrolments.id))
    .limit(request.limit + 1);
  const page = toPage(rows, request.limit, ({ at, asOf, enrolment, late }) => ({
    late,
    at,
    asOf,
    id: enrolment.id,
  }));
  const items = page.items.map(toMyCourse);
  return { items, next: page.next };
}

export { type LearnerProgress };

/** Without a team or a group it is everyone the scope covers. */
export interface CourseLearnersRequest extends Among {
  scope: UnitScope;
  courseId: string;
  /** Everyone without it. */
  status?: LearnerStatus;
  after?: EnrolmentKey;
  includeRemovalReview?: boolean;
  limit: number;
}

export async function coversCourse(
  db: Database,
  scope: UnitScope,
  courseId: string,
): Promise<boolean> {
  const [course] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.id, courseId),
        eq(courses.organisationId, scope.organisationId),
        notDeleted,
        courseInScope(scope, courses.id),
      ),
    );
  return course !== undefined;
}

const oldestFirst = [asc(enrolments.createdAt), asc(enrolments.id)];

const ofCourse = ({ scope, courseId, status, after, ...among }: CourseLearnersRequest) =>
  and(
    eq(enrolments.courseId, courseId),
    eq(enrolments.organisationId, scope.organisationId),
    enrolledAmong(scope, among),
    standsAs(status),
    beyond(after, '>'),
  );

/** Everyone in scope ever enrolled, or those who stand as asked, oldest first. Undefined when the scope has no such course. */
export async function listCourseLearners(
  db: Database,
  request: CourseLearnersRequest,
): Promise<Page<LearnerProgress, EnrolmentKey> | undefined> {
  if (!(await coversCourse(db, request.scope, request.courseId))) {
    return undefined;
  }
  const chosen = { where: ofCourse(request), first: oldestFirst, limit: request.limit + 1 };
  const reviewFor = request.includeRemovalReview
    ? { organisationId: request.scope.organisationId, courseId: request.courseId }
    : undefined;
  const rows = await learnerRows(db, chosen, oldestFirst, reviewFor);
  const page = toPage(rows, request.limit, (row) => ({ at: row.at, id: row.enrolment.id }));
  return { items: page.items.map(toLearner), next: page.next };
}
