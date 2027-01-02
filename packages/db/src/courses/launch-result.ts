import { sql } from 'drizzle-orm';
import { findCoachMemory } from '../coach-memory.js';
import { type CoachNote } from '../schema.js';
import { type Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { changeAttempt, RETURNING_ATTEMPT, type AttemptState } from './attempt-state.js';
import { rowsOf, timeText } from './raw.js';

export interface LaunchResultReport {
  organisationId: string;
  userId: string;
  launchId: string;
  /** Only a launch of this course. */
  onlyCourse?: string;
  /** From 0 to 1; left out when the session gave none. */
  score?: number;
  /** What the coach's page said, for the next session. Dropped where memory is off. */
  note?: CoachNote;
  /** Whether the site of this address may leave a note. Without it, none may. */
  mayNote?: (origin: string) => boolean;
}

/**
 * `not_found`: none of the person's attempts is at this launch. That is also the answer once the
 * course was launched again, as an attempt holds only its latest launch.
 */
export type LaunchResultRefusal = 'not_found' | 'not_enrolled' | 'not_published' | 'access_ended';

export type LaunchResultOutcome =
  | {
      status: 'recorded';
      attempt: AttemptState;
      courseId: string;
      score: number | null;
      recordedAt: Date;
    }
  | { status: LaunchResultRefusal };

interface Launched {
  attemptId: string;
  courseId: string;
  launchOrigin: string | null;
  removed: boolean;
  published: boolean;
  open: boolean;
}

// Lock the course attempt and enrollment until the result is saved.
async function attemptAt(
  db: Database,
  { organisationId, userId, launchId, onlyCourse }: LaunchResultReport,
): Promise<Launched | undefined> {
  const [found] = await rowsOf<Launched>(
    db,
    sql`select attempts.id::text as "attemptId", c.id::text as "courseId",
               attempts.state->>'launchOrigin' as "launchOrigin",
               e.removed_at is not null as "removed", c.published as "published",
               ${stillOpen()} as "open"
        from enrolments e
        join courses c on c.id = e.course_id and c.kind in ('coach', 'roleplay')
        join attempts on attempts.enrolment_id = e.id and attempts.item_id is null
          and attempts.number > 0
        where e.user_id = ${userId} and e.organisation_id = ${organisationId}
          and attempts.state->>'launchId' = ${launchId}::text
          and ${onlyCourse === undefined ? sql`true` : sql`c.id = ${onlyCourse}`}
        for update of attempts for no key update of e`,
  );
  return found;
}

// Asked inside the transaction, so a learner who turns memory off meanwhile is left with no note.
async function noteOf(db: Database, report: LaunchResultReport, origin: string | null) {
  const { note, mayNote } = report;
  if (!note || !origin || !mayNote?.(origin)) {
    return undefined;
  }
  const { company, learner } = await findCoachMemory(db, report, { hold: true });
  return company && learner ? note : undefined;
}

// The end of a session and its score arrive apart, in either order; the first score stays.
// A retry without skills keeps the feedback that already arrived.
async function store(db: Database, report: LaunchResultReport, launched: Launched) {
  const note = await noteOf(db, report, launched.launchOrigin);
  const [row] = await rowsOf<{ score: number | null; recordedAt: string }>(
    db,
    sql`insert into launch_results as r (launch_id, organisation_id, attempt_id, score, coach_note)
        values (${report.launchId}, ${report.organisationId}, ${launched.attemptId},
                ${report.score ?? null}, ${note ? JSON.stringify(note) : null}::jsonb)
        on conflict (launch_id) do update set score = coalesce(r.score, excluded.score),
          coach_note = case
            when r.note_forgotten then null
            when excluded.coach_note is null then r.coach_note
            else jsonb_build_object(
              'score', coalesce(r.score, excluded.score),
              'skills', coalesce(nullif(excluded.coach_note->'skills', '[]'::jsonb),
                                 r.coach_note->'skills', '[]'::jsonb))
          end
        returning r.score::float8 as "score", ${timeText(sql`r.recorded_at`)} as "recordedAt"`,
  );
  return { score: row.score, recordedAt: new Date(row.recordedAt) };
}

/** Records that the session of one launch is over, and completes the course with it. */
export function recordLaunchResult(
  db: Database,
  report: LaunchResultReport,
): Promise<LaunchResultOutcome> {
  return db.transaction(async (tx) => {
    const found = await attemptAt(tx, report);
    if (!found) {
      return { status: 'not_found' };
    }
    if (found.removed) {
      return { status: 'not_enrolled' };
    }
    if (!found.published) {
      return { status: 'not_published' };
    }
    if (!found.open) {
      return { status: 'access_ended' };
    }
    const stored = await store(tx, report, found);
    const attempt = await changeAttempt(
      tx,
      sql`update attempts set
            progress = 1,
            completed_at = coalesce(attempts.completed_at, now()),
            last_activity_at = greatest(attempts.last_activity_at, now())
          where attempts.id = ${found.attemptId}
          ${RETURNING_ATTEMPT}`,
    );
    if (!attempt) {
      throw new Error('the attempt of a launch went away while it was held');
    }
    return { status: 'recorded', attempt, courseId: found.courseId, ...stored };
  });
}
