import { and, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { seenAddon, type SeenAddon } from '../addons/seen.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { groupsOfEnrolment } from './groups/of-enrolment.js';
import { accessOf, toAccess, type AccessJson, type CourseAccess } from './access.js';
import { type AttemptState } from './attempt-state.js';
import { type CourseKindName } from './authoring.js';
import { countedAs, type CountedAs } from './counted-as.js';
import { type CoverRow } from './cover.js';
import { dueOfEnrolment, pathDayOfEnrolment, toDue, type DueJson } from './due.js';
import { itemCounts, type ItemCounts } from './item-counts.js';
import { type LaunchRequest } from './launch.js';
import { type OwnMark, toOwnMark } from './mark-read.js';
import { notDeleted } from './not-deleted.js';
import { layoutOf } from './outline-layout.js';
import { stateOf } from './renewing.js';
import { videoBeforeOf, type VideoBefore } from './video-before.js';

export { itemCounts, type ItemCounts };

const { attempts, courses, enrolments } = schema;

type AttemptRecord = typeof attempts.$inferSelect;
type CourseRecord = typeof courses.$inferSelect;
type EnrolmentRecord = typeof enrolments.$inferSelect;

export interface Learner {
  organisationId: string;
  userId: string;
}

/** For a read of `enrolments`: the day their access ends, if it has one. */
export const accessOfEnrolment = accessOf(sql`${enrolments}`);

/** The enrolments a person sees as theirs, one whose access has ended among them. For a read of `enrolments` with `courses`. */
export function visibleTo({ userId, organisationId }: Learner) {
  return and(
    eq(enrolments.userId, userId),
    eq(enrolments.organisationId, organisationId),
    isNull(enrolments.removedAt),
    or(courses.published, isNotNull(enrolments.completedAt)),
  );
}

// The current attempt of an enrolment: the one with the highest number, its items' rows aside.
export const currentAttempt = and(
  eq(attempts.enrolmentId, enrolments.id),
  isNull(attempts.itemId),
  sql`${attempts.number} = (select max(n.number) from attempts n
    where n.enrolment_id = ${enrolments.id} and n.item_id is null)`,
);

export function attemptStateOf(attempt: AttemptRecord | null): AttemptState | null {
  if (!attempt) {
    return null;
  }
  const position = Number(attempt.state.positionSeconds ?? 0);
  return {
    id: attempt.id,
    progress: attempt.progress,
    timeSpentSeconds: attempt.timeSpentSeconds,
    positionSeconds: Number.isFinite(position) ? position : 0,
    startedAt: attempt.startedAt,
    lastActivityAt: attempt.lastActivityAt,
    completedAt: attempt.completedAt,
  };
}

/** How a course is completed, in words a page can explain. */
export type LearnerCompletion =
  | { rule: Exclude<CourseRecord['completionRule'], 'watched_share' | null> }
  | { rule: 'watched_share'; percent: number };

/** A course as its learner sees it before opening it. The address comes only with a launch. */
export interface MyCourse extends OwnMark, CourseAccess {
  enrolmentId: string;
  enrolledAt: Date;
  completedAt: Date | null;
  /** The earliest due date of what gives the person the course. */
  dueAt: Date | null;
  /** Left out where it was not looked up, and when no learning path asks for a day. */
  pathDueAt?: Date;
  state: 'not_started' | 'in_progress' | 'completed';
  /** They completed it, and are taking it again to renew their certificate. Left out otherwise. */
  renewing?: true;
  /** Which figure of the person's summary counts it. */
  countedAs: CountedAs;
  /** False once the course is unpublished or the person's access ended. It stays in their lists. */
  available: boolean;
  course: CoverRow & {
    id: string;
    title: string;
    description: string | null;
    objectives: string[];
    /** Null for a course made of modules, or one from before courses had content. */
    kind: CourseKindName | null;
    durationSeconds: number | null;
    /** The site a link or LTI tool opens, for the page to name before the click. Null for other kinds. */
    linkHost: string | null;
    /** Left out unless it opens an add-on. */
    addon?: SeenAddon;
    completion: LearnerCompletion | null;
    video?: VideoBefore;
    outlineLayout?: CourseRecord['outlineLayout'];
  };
  /** How far the person is with the course as a whole. */
  attempt: AttemptState | null;
  itemCounts?: ItemCounts;
  /** The groups of the course this person is in. Left out where nobody looked, and for none. */
  groups?: string[];
}

interface MyCourseRow {
  enrolment: EnrolmentRecord;
  course: CourseRecord;
  attempt: AttemptRecord | null;
  itemCounts: ItemCounts | null;
  due: DueJson;
  access?: AccessJson;
  countedAs: CountedAs;
  pathDay?: string | null;
  groups?: string[] | null;
  /** Left out where it was not looked up. */
  addon?: SeenAddon | null;
}

type Played<Kind> = Pick<CourseRecord, 'completionPercent' | 'completionRule' | 'contentUrl'> & {
  kind: Kind;
};

/** How content is completed: a course's own, or an item's. */
export function completionOf(course: Played<CourseKindName>): LearnerCompletion {
  if (course.kind === 'scorm' || course.kind === 'cmi5') {
    return { rule: course.completionRule === 'on_open' ? 'on_open' : 'content_reports' };
  }
  if (course.kind === 'video') {
    return { rule: 'watched_share', percent: course.completionPercent ?? 100 };
  }
  if (course.kind === 'lti') {
    return { rule: 'tool_reports' };
  }
  if (course.completionRule === 'on_result' || course.completionRule === 'on_answer') {
    return { rule: course.completionRule };
  }
  return { rule: course.completionRule === 'on_open' ? 'on_open' : 'on_confirm' };
}

export function linkHostOf(course: Played<CourseKindName | null>): string | null {
  const isLink = (course.kind === 'link' || course.kind === 'lti') && course.contentUrl !== null;
  return isLink && URL.canParse(course.contentUrl as string)
    ? new URL(course.contentUrl as string).hostname
    : null;
}

/** What a course says of itself before it is opened. */
export function toSeenCourse(
  course: CourseRecord,
  attempt: AttemptRecord | null,
): MyCourse['course'] {
  const { title, description, objectives, coverPhoto, coverVersion, kind } = course;
  return {
    ...{ id: course.id, title, description, objectives, coverPhoto, coverVersion, kind },
    durationSeconds: course.durationSeconds,
    linkHost: linkHostOf(course),
    completion: kind === null ? null : completionOf({ ...course, kind }),
    ...videoBeforeOf(course, attempt),
    ...layoutOf(course),
  };
}

export function toMyCourse(row: MyCourseRow): MyCourse {
  const { enrolment, course, itemCounts: counts } = row;
  // One set aside is of an earlier round: nothing is started in this one yet.
  const attempt = row.attempt && row.attempt.number > 0 ? row.attempt : null;
  const access = toAccess(row.access);
  return {
    enrolmentId: enrolment.id,
    enrolledAt: enrolment.createdAt,
    completedAt: enrolment.completedAt,
    ...toOwnMark(enrolment, row.attempt),
    dueAt: toDue(row.due).dueAt,
    ...(row.pathDay ? { pathDueAt: new Date(row.pathDay) } : {}),
    ...access,
    ...stateOf(enrolment.completedAt, row.countedAs, attempt !== null),
    countedAs: row.countedAs,
    available: course.published && !access.ended,
    course: { ...toSeenCourse(course, attempt), ...(row.addon ? { addon: row.addon } : {}) },
    attempt: attemptStateOf(attempt),
    ...(counts ? { itemCounts: counts } : {}),
    ...(row.groups ? { groups: row.groups } : {}),
  };
}

export type MyCourseResult =
  | { status: 'found'; course: MyCourse }
  | { status: 'not_found' | 'not_enrolled' | 'not_published' };

const askedCourse = ({ courseId, organisationId }: LaunchRequest) =>
  and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted);

/** One of the person's courses as their list shows it. It only reads: nothing starts or completes. */
export async function findMyCourse(db: Database, request: LaunchRequest): Promise<MyCourseResult> {
  const [row] = await db
    .select({
      course: courses,
      enrolment: enrolments,
      attempt: attempts,
      itemCounts,
      due: dueOfEnrolment,
      access: accessOfEnrolment,
      countedAs,
      pathDay: pathDayOfEnrolment,
      groups: groupsOfEnrolment,
      addon: seenAddon(courses.ltiToolId),
    })
    .from(courses)
    .leftJoin(
      enrolments,
      and(
        eq(enrolments.courseId, courses.id),
        eq(enrolments.userId, request.userId),
        eq(enrolments.organisationId, request.organisationId),
        isNull(enrolments.removedAt),
      ),
    )
    .leftJoin(attempts, currentAttempt)
    .where(askedCourse(request));
  if (!row) {
    return { status: 'not_found' };
  }
  const { enrolment, ...rest } = row;
  if (!enrolment) {
    return { status: 'not_enrolled' };
  }
  // The list's rule: a course that is not published is shown only to those who completed it.
  if (!(rest.course.published || enrolment.completedAt)) {
    return { status: 'not_published' };
  }
  return { status: 'found', course: toMyCourse({ enrolment, ...rest }) };
}
