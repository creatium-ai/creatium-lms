import { sql } from 'drizzle-orm';
import { type Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { changeAttempt, RETURNING_ATTEMPT, type AttemptState } from './attempt-state.js';
import { rowsOf, timeText } from './raw.js';

export interface LaunchResultReport {
  organisationId: string;
  userId: string;
  launchId: string;
  /** From 0 to 1; left out when the session gave none. */
  score?: number;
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
  removed: boolean;
  published: boolean;
  open: boolean;
}

// Holds the attempt, so a new launch waits until this result is in, and the enrolment, so a
// removal or a new end does too. Only the course's own: a coach
// or roleplay is not an item of a course yet.
async function attemptAt(
  db: Database,
  { organisationId, userId, launchId }: LaunchResultReport,
): Promise<Launched | undefined> {
  const [found] = await rowsOf<Launched>(
    db,
    sql`select attempts.id::text as "attemptId", c.id::text as "courseId",
               e.removed_at is not null as "removed", c.published as "published",
               ${stillOpen()} as "open"
        from enrolments e
        join courses c on c.id = e.course_id and c.kind in ('coach', 'roleplay')
        join attempts on attempts.enrolment_id = e.id and attempts.item_id is null
        where e.user_id = ${userId} and e.organisation_id = ${organisationId}
          and attempts.state->>'launchId' = ${launchId}::text
        for update of attempts for no key update of e`,
  );
  return found;
}

// The end of a session and its score arrive apart, in either order; the first score stays.
async function store(db: Database, report: LaunchResultReport, attemptId: string) {
  const [row] = await rowsOf<{ score: number | null; recordedAt: string }>(
    db,
    sql`insert into launch_results as r (launch_id, organisation_id, attempt_id, score)
        values (${report.launchId}, ${report.organisationId}, ${attemptId}, ${report.score ?? null})
        on conflict (launch_id) do update set score = coalesce(r.score, excluded.score)
        -- The far end's own server knows better than the browser, once it has signed a score.
        returning coalesce((select s.score from signed_launches s where s.launch_id = r.launch_id),
                    r.score)::float8 as "score", ${timeText(sql`r.recorded_at`)} as "recordedAt"`,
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
    const stored = await store(tx, report, found.attemptId);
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
