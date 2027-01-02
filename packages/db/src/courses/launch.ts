import { and, eq, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { changeAttempt, RETURNING_ATTEMPT, type AttemptState } from './attempt-state.js';
import { type CourseKindName, type CourseRow } from './authoring.js';
import { creditLaunchTime } from './content-result.js';
import { type CourseItemRow } from './modules/values.js';
import { notDeleted, notDeletedIn } from './not-deleted.js';
import { playsAnother, STARTED_OVER } from './played-file.js';
import { rowsOf } from './raw.js';
import { waitsForTab } from './scorm/tab-pages.js';

const { courses } = schema;

export interface LaunchRequest {
  organisationId: string;
  userId: string;
  courseId: string;
  /** The kinds this caller can open. Left out, any kind is launched. */
  kinds?: readonly CourseKindName[];
}

/**
 * `changed`: something moved between the write and the look at why; asking again settles it.
 * `opens_after`: the lesson opens in order, and one before it is not completed yet.
 * `wrong_kind`: the course is not one of the caller's `kinds`, so nothing was started.
 */
export type LaunchRefusal =
  | 'not_found'
  | 'not_enrolled'
  | 'not_published'
  | 'deactivated'
  /** The day their access ends has passed. */
  | 'access_ended'
  | 'changed'
  | 'wrong_kind'
  | 'item_not_found'
  | 'opens_after';

/**
 * What a launch opens: the course itself, or `item` of a course made of modules. `launchId` names
 * this launch: only its player's reports count from now on.
 */
export interface Launched {
  attempt: AttemptState;
  course: CourseRow;
  item: CourseItemRow | null;
  launchId: string;
}

export type LaunchResult = ({ status: 'launched' } & Launched) | { status: LaunchRefusal };

interface Standing {
  enrolled: boolean;
  published: boolean;
  active: boolean;
  open: boolean;
}

// Enrolment is looked at before the course's state, so a person who is not enrolled learns
// nothing about a course beyond that it is in their organisation.
export async function whyNotLaunched(db: Database, request: LaunchRequest): Promise<LaunchRefusal> {
  const [standing] = await rowsOf<Standing>(
    db,
    sql`select e.id is not null as "enrolled", c.published as "published",
               coalesce(u.status = 'active', false) as "active",
               ${stillOpen()} as "open"
        from courses c
        left join users u on u.id = ${request.userId} and u.organisation_id = c.organisation_id
        left join enrolments e
          on e.course_id = c.id and e.user_id = u.id and e.removed_at is null
        where c.id = ${request.courseId} and c.organisation_id = ${request.organisationId}
          and ${notDeletedIn('c')}`,
  );
  if (!standing) {
    return 'not_found';
  }
  if (!standing.enrolled) {
    return 'not_enrolled';
  }
  if (!standing.published) {
    return 'not_published';
  }
  if (!standing.active) {
    return 'deactivated';
  }
  return standing.open ? 'changed' : 'access_ended';
}

export const fitsKinds = (
  { kind }: { kind: CourseKindName | null },
  kinds: LaunchRequest['kinds'],
): boolean => !kinds || (kind !== null && kinds.includes(kind));

// The kind is said last: someone with no standing learns only what any other launch tells them.
async function whyWrongKind(db: Database, request: LaunchRequest): Promise<LaunchRefusal> {
  const why = await whyNotLaunched(db, request);
  return why === 'changed' ? 'wrong_kind' : why;
}

/** More to write for a launch, possibly giving the content's new total time in seconds. */
export type Alongside = (tx: Transaction, launched: Launched) => Promise<number | void>;

/** Held to the end of a launch: no change of the course lands between the attempt and the answer. */
export async function holdCourse(
  tx: Transaction,
  { organisationId, courseId }: Pick<LaunchRequest, 'organisationId' | 'courseId'>,
): Promise<CourseRow | undefined> {
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted))
    .for('share');
  return course;
}

// A video may have been shortened since the place was saved.
export const withinLength = (attempt: AttemptState, durationSeconds: number | null) => ({
  ...attempt,
  positionSeconds: Math.min(attempt.positionSeconds, durationSeconds ?? 0),
});

/** What is there of it already, so that two launches of one moment are one coming back. */
const holdOwnAttempt = (tx: Transaction, { userId, courseId, organisationId }: LaunchRequest) =>
  tx.execute(sql`select 1 from attempts a join enrolments e on e.id = a.enrolment_id
    where e.user_id = ${userId} and e.course_id = ${courseId}
      and e.organisation_id = ${organisationId} and a.number = 1
    for no key update of a`);

/** Starts the person's attempt at a course or carries on with it, against one state of the course. */
export async function launchCourse(
  db: Database,
  request: LaunchRequest,
  alongside?: Alongside,
): Promise<LaunchResult> {
  const launchId = crypto.randomUUID();
  const launched = await db.transaction(async (tx) => {
    const course = await holdCourse(tx, request);
    // A course made of modules has nothing of its own to open: its items are launched instead.
    if (course && (course.hasModules || !fitsKinds(course, request.kinds))) {
      return 'wrong_kind' as const;
    }
    if (course) {
      await holdOwnAttempt(tx, request);
    }
    const attempt = course && (await writeAttempt(tx, request, course, launchId));
    if (!attempt) {
      return undefined;
    }
    const time = await alongside?.(tx, { attempt, course, item: null, launchId });
    return { attempt: await creditLaunchTime(tx, attempt, time), course };
  });
  if (launched === 'wrong_kind') {
    return { status: await whyWrongKind(db, request) };
  }
  if (!launched) {
    return { status: await whyNotLaunched(db, request) };
  }
  const { course } = launched;
  const attempt = withinLength(launched.attempt, course.durationSeconds);
  return { status: 'launched', attempt, course, item: null, launchId };
}

/** Whether the person may start this course now: enrolled and not past their end, active, and
 * the course published. */
export const mayStart = ({ organisationId, userId, courseId }: LaunchRequest): SQL => sql`
  e.user_id = ${userId} and e.course_id = ${courseId} and e.organisation_id = ${organisationId}
  and e.removed_at is null and ${stillOpen()} and c.published and u.status = 'active'`;

/** What a new launch does to an attempt that is there already. */
export const LAUNCHED_AGAIN: SQL = sql`
  last_activity_at = greatest(attempts.last_activity_at, now()),
  -- A new player counts from the credited time, and an older player's reports stop counting.
  state = case when ${playsAnother(sql`excluded.state->>'videoId'`)} then ${STARTED_OVER}
    else attempts.state end - 'watchedSeconds' - 'reportSequence' || excluded.state,
  progress = greatest(attempts.progress, excluded.progress),
  completed_at = coalesce(attempts.completed_at, excluded.completed_at)`;

async function writeAttempt(
  tx: Transaction,
  request: LaunchRequest,
  course: CourseRow,
  launchId: string,
): Promise<AttemptState | undefined> {
  const waits = await waitsForTab(tx, { ...course, courseId: course.id, itemId: null });
  const opens = sql`c.completion_rule = 'on_open' and not ${waits}::boolean`;
  // The course address can change while the player is open.
  const { kind, contentUrl } = course;
  const origin =
    (kind === 'coach' || kind === 'roleplay') && contentUrl ? new URL(contentUrl).origin : null;
  const launch = sql`jsonb_strip_nulls(jsonb_build_object(
    'launchId', ${launchId}::text, 'videoId', c.video_id::text, 'launchOrigin', ${origin}::text))`;
  return changeAttempt(
    tx,
    sql`insert into attempts (organisation_id, enrolment_id, number, state, progress, completed_at)
        select e.organisation_id, e.id, 1, ${launch},
               case when ${opens} then 1 else 0 end,
               case when ${opens} then now() end
        from enrolments e
        join courses c on c.id = e.course_id
        join users u on u.id = e.user_id
        where ${mayStart(request)}
        on conflict (enrolment_id, number) do update set ${LAUNCHED_AGAIN}
        ${RETURNING_ATTEMPT}`,
  );
}
