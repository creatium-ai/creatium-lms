import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { type Database } from '../sign-in.js';
import { changeAttempt, RETURNING_ATTEMPT } from './attempt-state.js';
import { type CourseKindName } from './content-values.js';
import { holdAttempt } from './items/total.js';
import { rowsOf } from './raw.js';

/** What a launch opened: its course, or one item of it. */
export interface PlayedContent {
  kind: CourseKindName | null;
  contentUrl: string | null;
  launchTargetId: string | null;
}

export interface SignedResultReport {
  attemptId: string;
  launchId: string;
  /** From 0 to 1, or null when the session gave none. */
  score: number | null;
  /** Whether whoever signed the result runs this content. */
  isFrom: (played: PlayedContent) => boolean;
}

export type SignedResultRefusal = 'not_found' | 'not_enrolled' | 'not_published' | 'deactivated';

export type SignedResultOutcome =
  | { status: 'recorded'; organisationId: string; courseId: string }
  | { status: SignedResultRefusal };

interface Reported extends PlayedContent {
  organisationId: string;
  courseId: string;
  removed: boolean;
  published: boolean;
  active: boolean;
}

// An evaluation can land after the learner has opened the course again. The end of its session
// was kept then, so an earlier launch is known by that row.
async function launchOf(
  tx: Transaction,
  { attemptId, launchId }: SignedResultReport,
): Promise<Reported | undefined> {
  const [found] = await rowsOf<Reported>(
    tx,
    sql`select e.organisation_id::text as "organisationId", c.id::text as "courseId",
               e.removed_at is not null as "removed", c.published as "published",
               u.status = 'active' as "active",
               case when a.item_id is null then c.kind else i.kind end as "kind",
               case when a.item_id is null then c.content_url else i.content_url end as "contentUrl",
               case when a.item_id is null then c.launch_target_id
                 else i.launch_target_id end as "launchTargetId"
        from attempts a
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join users u on u.id = e.user_id
        left join course_items i on i.id = a.item_id
        where a.id = ${attemptId}
          and (i.id is null or i.removed_at is null)
          and (a.state->>'launchId' = ${launchId}::text or exists (
            select 1 from launch_results r where r.launch_id = ${launchId} and r.attempt_id = a.id))`,
  );
  return found;
}

function refusalOf(found: Reported): SignedResultRefusal | undefined {
  if (found.removed) {
    return 'not_enrolled';
  }
  if (!found.active) {
    return 'deactivated';
  }
  return found.published ? undefined : 'not_published';
}

const keepSession = (tx: Transaction, report: SignedResultReport, organisationId: string) =>
  tx.execute(
    sql`insert into launch_results as r (launch_id, organisation_id, attempt_id, score)
        values (${report.launchId}, ${organisationId}, ${report.attemptId}, ${report.score})
        on conflict (launch_id) do update set score = coalesce(excluded.score, r.score)`,
  );

/**
 * The score is shown from the attempt's `signedResult`, which only this writes. `launch_results`
 * alone would not do: older versions also kept what a browser said there. It names the content it
 * is of, so a score does not outlive a change of what the course opens.
 */
async function moveAttempt(tx: Transaction, report: SignedResultReport, played: PlayedContent) {
  const { launchId, score } = report;
  const kept = sql`jsonb_build_object('signedResult', jsonb_build_object(
    'launchId', ${launchId}::text, 'score', ${score}::float8,
    'contentUrl', ${played.contentUrl}::text, 'launchTargetId', ${played.launchTargetId}::text))`;
  await changeAttempt(
    tx,
    sql`update attempts set
          state = case
            when ${score}::float8 is null then attempts.state
            -- A late score of an earlier launch does not replace the latest one's.
            when attempts.state->>'launchId' <> ${launchId}::text
              and attempts.state->'signedResult'->>'launchId' = attempts.state->>'launchId'
              then attempts.state
            else attempts.state || ${kept} end,
          progress = 1,
          completed_at = coalesce(attempts.completed_at, now()),
          last_activity_at = greatest(attempts.last_activity_at, now())
        where attempts.id = ${report.attemptId}
        ${RETURNING_ATTEMPT}`,
  );
}

/**
 * Keeps the result a coach, roleplay or assessment server signed, and completes what was launched.
 * The caller has checked the signature. The same result may be sent again.
 */
export function recordSignedResult(
  db: Database,
  report: SignedResultReport,
): Promise<SignedResultOutcome> {
  return db.transaction(async (tx) => {
    await holdAttempt(tx, sql`${report.attemptId}::uuid`);
    const found = await launchOf(tx, report);
    if (!found || !report.isFrom(found)) {
      return { status: 'not_found' };
    }
    const refused = refusalOf(found);
    if (refused) {
      return { status: refused };
    }
    const { organisationId, courseId } = found;
    await keepSession(tx, report, organisationId);
    await moveAttempt(tx, report, found);
    return { status: 'recorded', organisationId, courseId };
  });
}
