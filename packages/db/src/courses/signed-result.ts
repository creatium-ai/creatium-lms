import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { signedLaunches } from '../schema.js';
import { type Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { type LearningEvent } from './events.js';
import { changeAttempt, RETURNING_ATTEMPT } from './attempt-state.js';
import { type CourseKindName } from './content-values.js';
import { holdAttempt } from './items/total.js';
import { type Launched } from './launch.js';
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
  /** When the sender signed it, by its own clock. */
  signedAt: Date;
  /** Whether whoever signed the result runs this content. */
  isFrom: (played: PlayedContent) => boolean;
}

export type SignedResultRefusal =
  'not_found' | 'not_enrolled' | 'not_published' | 'access_ended' | 'deactivated';

export type SignedResultOutcome =
  | { status: 'recorded'; organisationId: string; courseId: string; events?: LearningEvent[] }
  | { status: SignedResultRefusal };

interface Reported extends PlayedContent {
  organisationId: string;
  courseId: string;
  removed: boolean;
  published: boolean;
  active: boolean;
  open: boolean;
}

/** Remembers a launch handed to a site that may sign results. Written with the launch itself. */
export async function keepSignedLaunch(
  tx: Transaction,
  { attempt, course, item, launchId }: Launched,
): Promise<void> {
  const { contentUrl, launchTargetId } = item ?? course;
  if (contentUrl === null) {
    throw new Error('a launch with no address cannot be handed to another site');
  }
  const { organisationId } = course;
  await tx
    .insert(signedLaunches)
    .values({ launchId, organisationId, attemptId: attempt.id, contentUrl, launchTargetId });
}

// Any launch that was handed out, not only the latest: a learner may open an assessment again
// before the first session has its score. Nothing once the course opens something else.
async function launchOf(
  tx: Transaction,
  { attemptId, launchId }: SignedResultReport,
): Promise<Reported | undefined> {
  const [found] = await rowsOf<Reported>(
    tx,
    sql`select e.organisation_id::text as "organisationId", c.id::text as "courseId",
               e.removed_at is not null as "removed", c.published as "published",
               u.status = 'active' as "active", ${stillOpen()} as "open",
               case when a.item_id is null then c.kind else i.kind end as "kind",
               s.content_url as "contentUrl", s.launch_target_id as "launchTargetId"
        from signed_launches s
        join attempts a on a.id = s.attempt_id
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join users u on u.id = e.user_id
        left join course_items i on i.id = a.item_id
        where s.launch_id = ${launchId} and s.attempt_id = ${attemptId}
          and (i.id is null or i.removed_at is null)
          and s.content_url = case when a.item_id is null then c.content_url
            else i.content_url end
          and s.launch_target_id is not distinct from
            case when a.item_id is null then c.launch_target_id else i.launch_target_id end
        for no key update of e`,
  );
  return found;
}

function refusalOf(found: Reported): SignedResultRefusal | undefined {
  if (found.removed) {
    return 'not_enrolled';
  }
  if (!found.open) {
    return 'access_ended';
  }
  if (!found.active) {
    return 'deactivated';
  }
  return found.published ? undefined : 'not_published';
}

// The sender's clock orders results. At the same instant, keep the higher score in either order.
async function keepScore(
  tx: Transaction,
  { launchId, score, signedAt }: SignedResultReport,
): Promise<void> {
  if (score === null) {
    return;
  }
  const at = signedAt.toISOString();
  await tx.execute(
    sql`update signed_launches set score = ${score}, signed_at = ${at}::timestamptz
        where launch_id = ${launchId}
          and (signed_at is null or (signed_at, score) < (${at}::timestamptz, ${score}::float8))`,
  );
}

const complete = (tx: Transaction, attemptId: string) =>
  changeAttempt(
    tx,
    sql`update attempts set
          progress = 1,
          completed_at = coalesce(attempts.completed_at, now()),
          last_activity_at = greatest(attempts.last_activity_at, now())
        where attempts.id = ${attemptId}
        ${RETURNING_ATTEMPT}`,
  );

/**
 * Keeps the result a coach, roleplay or assessment server signed, and completes what was launched.
 * The caller has checked the signature. The same result may be sent again. Throws
 * `CompanyClosedError` while the company is closed.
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
    // Nobody signs in here, so nothing before this kept a closed company, or one on the move, as it is.
    await holdOpenCompany(tx, found.organisationId, 'share');
    const refused = refusalOf(found);
    if (refused) {
      return { status: refused };
    }
    const { organisationId, courseId } = found;
    await keepScore(tx, report);
    const attempt = await complete(tx, report.attemptId);
    return { status: 'recorded', organisationId, courseId, events: attempt?.events };
  });
}
