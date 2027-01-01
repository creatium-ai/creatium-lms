import { sql, type SQL } from 'drizzle-orm';
import { type Database } from '../sign-in.js';
import { type ChangeSeen, type LearningEvent, learningEvents } from './events.js';
import { addUpEnrolment, FIRST_COMPLETION } from './items/total.js';
import { KEEP_STEPS } from './keep-events.js';
import { rowsOf, timeText } from './raw.js';

/** How far one attempt is. `positionSeconds` is where a video was left; 0 for other kinds. */
export interface AttemptState {
  id: string;
  progress: number;
  timeSpentSeconds: number;
  positionSeconds: number;
  startedAt: Date;
  lastActivityAt: Date;
  completedAt: Date | null;
  /** Only marks by hand made it: its two dates are then no start and no visit. For the staff. */
  unopened?: true;
  /** What the change that returned this did for the first time. Left out when that is nothing. */
  events?: LearningEvent[];
}

export interface AttemptRow {
  id: string;
  progress: number;
  timeSpentSeconds: number;
  positionSeconds: number;
  startedAt: string;
  lastActivityAt: string;
  completedAt: string | null;
}

/** What a statement on `attempts` returns for the caller, cast so every driver reads it alike. */
export const ATTEMPT_COLUMNS: SQL = sql`
  attempts.id::text as "id",
  attempts.progress::float8 as "progress",
  attempts.time_spent_seconds::float8 as "timeSpentSeconds",
  coalesce((attempts.state->>'positionSeconds')::float8, 0) as "positionSeconds",
  ${timeText(sql`attempts.started_at`)} as "startedAt",
  ${timeText(sql`attempts.last_activity_at`)} as "lastActivityAt",
  ${timeText(sql`attempts.completed_at`)} as "completedAt"`;

export function toAttemptState(row: AttemptRow): AttemptState {
  return {
    id: row.id,
    progress: Number(row.progress),
    timeSpentSeconds: Number(row.timeSpentSeconds),
    positionSeconds: Number(row.positionSeconds),
    startedAt: new Date(row.startedAt),
    lastActivityAt: new Date(row.lastActivityAt),
    completedAt: row.completedAt === null ? null : new Date(row.completedAt),
  };
}

/** How stale a person's last activity may get before a new one is written down. */
export const ACTIVITY_EVERY = sql`interval '1 hour'`;

const LEARNER_OF_CHANGE = sql`
  learner_of_change as (
    select e.user_id, e.organisation_id, e.course_id from changed join enrolments e on e.id = changed.enrolment_id
  )`;

// A person's first activity adds their row; later ones move it on at most once an hour. The
// update finds nothing to change most of the time, and then it takes no lock, where an upsert
// would lock the row on every progress report.
const NOTE_ACTIVITY = sql`,
  first_activity as (
    insert into learner_activity (user_id, organisation_id, last_active_at)
    select user_id, organisation_id, now() from learner_of_change
    on conflict (user_id) do nothing
    returning user_id
  ),
  later_activity as (
    update learner_activity set last_active_at = now()
    from learner_of_change l
    where learner_activity.user_id = l.user_id
      and learner_activity.last_active_at < now() - ${ACTIVITY_EVERY}
    returning learner_activity.user_id
  )`;

interface ChangedRow extends AttemptRow, ChangeSeen {
  enrolmentId: string;
  finished: boolean;
}

// `earlier` is the row as it was before this statement. An item's attempt is held by then, so that
// is what the last change left. A course's first launch may wait here for another one, and then
// only `is_new` tells which of the two made the row.
const WHAT_CHANGED = sql`
  select changed."id", changed."progress", changed."timeSpentSeconds", changed."positionSeconds",
         changed."startedAt", changed."lastActivityAt", changed."completedAt",
         changed.enrolment_id::text as "enrolmentId", changed.item_id::text as "itemId",
         l.organisation_id::text as "organisationId", l.user_id::text as "userId",
         l.course_id::text as "courseId",
         changed.is_new and earlier.id is null as "began",
         earlier.id is not null
           and changed.video_id is distinct from earlier.state->>'videoId' as "replaced",
         changed.item_id is not null and changed.completed_at is not null
           and earlier.completed_at is null as "itemDone",
         exists (select 1 from first_completion) as "finished"
  from changed
  cross join learner_of_change l
  left join attempts earlier on earlier.id = changed."id"::uuid`;

/** Who makes a change. What a trainer does says nothing of when the learner was last active. */
export type ChangedBy = 'learner' | 'trainer';

/**
 * Changes one attempt, copies a first completion to the enrolment, notes that the learner was active
 * and keeps what they did in the learning log, in one statement. An item's attempt then moves the
 * course's own row on: the caller has both held with `holdAttempt`, in the transaction it passes.
 */
export async function changeAttempt(
  db: Database,
  change: SQL,
  by: ChangedBy = 'learner',
): Promise<AttemptState | undefined> {
  const [row] = await rowsOf<ChangedRow>(
    db,
    sql`with changed as (${change}),
        ${FIRST_COMPLETION},
        ${LEARNER_OF_CHANGE}
        ${by === 'learner' ? NOTE_ACTIVITY : sql``},
        ${KEEP_STEPS}
        ${WHAT_CHANGED}`,
  );
  if (!row) {
    return undefined;
  }
  const ofCourse = row.finished ? row.id : undefined;
  const finished = row.itemId === null ? ofCourse : await addUpEnrolment(db, row.enrolmentId);
  const events = learningEvents(row, finished);
  return { ...toAttemptState(row), ...(events.length > 0 && { events }) };
}

export const RETURNING_ATTEMPT: SQL = sql`returning ${ATTEMPT_COLUMNS},
  attempts.enrolment_id, attempts.item_id, attempts.completed_at, attempts.last_activity_at,
  attempts.xmax = 0 as is_new,
  attempts.state->>'videoId' as video_id`;
