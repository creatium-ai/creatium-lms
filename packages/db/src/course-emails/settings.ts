import { eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { dropWaiting } from '../mail-queue/index.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { courseEmailSettings } from '../schema.js';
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

/**
 * False when it was so already. What is not over when it is turned off is gone, also what a server
 * took just now: that would wait again when the mail server does not take it.
 */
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
  await dropWaiting(tx, organisationId, COURSE_ASSIGNED);
  return removed.length > 0;
}

/** `busy`: courses were being given for too long. Nothing was saved. */
export type TurnEmailsResult = 'saved' | 'not_allowed' | 'busy';

/**
 * Saving what is there already changes and records nothing. It waits while a file of assignments is
 * being saved: its admin was told whether people are emailed, and an email cannot be taken back.
 */
export function turnCourseEmails(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  on: boolean,
): Promise<TurnEmailsResult> {
  const change = changeByHand<TurnEmailsResult>(db, async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
    if (await turn(tx, organisationId, on)) {
      await recordAudit(tx, actor, {
        action: 'course_emails.changed',
        targetId: organisationId,
        details: { courseEmails: on ? 'on' : 'off' },
      });
    }
    return 'saved';
  });
  return change.catch((err: unknown) => {
    if (isBusy(err)) {
      return 'busy';
    }
    throw err;
  });
}
