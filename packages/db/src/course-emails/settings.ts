import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { courseEmailSettings, mailQueue } from '../schema.js';
import { type Database } from '../sign-in.js';

/** The kind in the mail queue. The trigger on `enrolments` writes it too. */
export const COURSE_ASSIGNED = 'course_assigned';

/** Whether the company emails learners about new courses. */
export async function courseEmailsOn(db: Database, organisationId: string): Promise<boolean> {
  const rows = await db
    .select()
    .from(courseEmailSettings)
    .where(eq(courseEmailSettings.organisationId, organisationId));
  return rows.length > 0;
}

/** False when it was so already. What still waits when it is turned off is never sent. */
async function turn(tx: Transaction, organisationId: string, on: boolean): Promise<boolean> {
  if (on) {
    const added = await tx
      .insert(courseEmailSettings)
      .values({ organisationId })
      .onConflictDoNothing()
      .returning();
    return added.length > 0;
  }
  const removed = await tx
    .delete(courseEmailSettings)
    .where(eq(courseEmailSettings.organisationId, organisationId))
    .returning();
  await tx
    .delete(mailQueue)
    .where(
      and(
        eq(mailQueue.organisationId, organisationId),
        eq(mailQueue.kind, COURSE_ASSIGNED),
        eq(mailQueue.state, 'waiting'),
      ),
    );
  return removed.length > 0;
}

/** Saving what is there already changes and records nothing. */
export function turnCourseEmails(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  on: boolean,
): Promise<'saved' | 'not_allowed'> {
  return db.transaction(async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    if (await turn(tx, organisationId, on)) {
      await recordAudit(tx, actor, {
        action: 'course_emails.changed',
        targetId: organisationId,
        details: { courseEmails: on ? 'on' : 'off' },
      });
    }
    return 'saved';
  });
}

/** So many people, of the emails of the last week. */
export interface NotEmailed {
  /** Given up, or still tried again. */
  notSent: number;
  /** The mail server may have it, and never said so. It is not sent again. */
  unsure: number;
}

export async function countNotEmailed(db: Database, organisationId: string): Promise<NotEmailed> {
  const { state, giveUpAt, kind, createdAt, userId } = mailQueue;
  const people = sql`count(distinct ${userId})`;
  const notSent = sql`${state} = 'failed' or (${state} = 'waiting' and ${giveUpAt} is not null)`;
  const [counted] = await db
    .select({
      notSent: sql<number>`(${people} filter (where ${notSent}))::int`,
      unsure: sql<number>`(${people} filter (where ${state} = 'unsure'))::int`,
    })
    .from(mailQueue)
    .where(
      and(
        eq(mailQueue.organisationId, organisationId),
        eq(kind, COURSE_ASSIGNED),
        sql`${createdAt} > now() - interval '7 days'`,
      ),
    );
  return counted;
}
