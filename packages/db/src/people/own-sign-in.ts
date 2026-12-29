import { and, desc, eq, sql, TransactionRollbackError } from 'drizzle-orm';
import { recordAudit, type OwnSignInAction, type Transaction } from '../audit.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { queueSignInChange, type SignInActor } from './sign-in-letter.js';
import { type PeopleActor } from './types.js';

const { auditEvents, users } = schema;

// One change to a person's sign-in at a time. False for someone who was deactivated meanwhile.
async function lockSelf(tx: Transaction, { id, organisationId }: PeopleActor): Promise<boolean> {
  const [me] = await tx
    .select({ status: users.status })
    .from(users)
    .where(and(eq(users.id, id), eq(users.organisationId, organisationId)))
    .for('no key update');
  return me?.status === 'active';
}

/**
 * Records that the actor changed how they sign in, around the change itself. The record is
 * written first and kept only when `change` succeeds, so there is no change without a record.
 * False, and nothing done, for someone who is no longer active.
 */
export function changeOwnSignIn(
  db: Database,
  actor: SignInActor,
  action: OwnSignInAction,
  change: () => Promise<void>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await lockSelf(tx, actor))) {
      return false;
    }
    await recordAudit(tx, actor, { action, targetId: actor.id, details: {} });
    await change();
    await queueSignInChange(tx, actor, action);
    return true;
  });
}

/**
 * Records that an invited person chose their first password, around the choosing itself, as
 * `changeOwnSignIn` does. Nothing is kept of one that was not set.
 */
export async function recordFirstPassword<T extends { ok: boolean }>(
  tx: Transaction,
  { personId: id, organisationId }: { personId: string; organisationId: string },
  choose: () => Promise<T>,
): Promise<T> {
  let chosen: T | undefined;
  try {
    await tx.transaction(async (step) => {
      const actor = { organisationId, id, requestId: null };
      const event = { action: 'person.password_created', targetId: id, details: {} } as const;
      await recordAudit(step, actor, event);
      chosen = await choose();
      if (!chosen.ok) {
        step.rollback();
      }
    });
  } catch (error) {
    if (!(chosen && error instanceof TransactionRollbackError)) {
      throw error;
    }
  }
  return chosen as T;
}

/**
 * Two-step sign-in is turned on at the sign-in server, so the LMS learns of it afterwards. True
 * the first time an authenticator set up at `since` is seen in this company, however many pages ask
 * at once. Each company of the account records it, and one email tells of it.
 */
export function noteTwoStepOn(db: Database, actor: SignInActor, since: Date): Promise<boolean> {
  const action = 'person.two_step_on';
  return db.transaction(async (tx) => {
    if (!(await lockSelf(tx, actor))) {
      return false;
    }
    const [last] = await tx
      .select({ at: auditEvents.createdAt })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.organisationId, actor.organisationId),
          eq(auditEvents.targetId, actor.id),
          eq(auditEvents.action, action),
        ),
      )
      .orderBy(desc(auditEvents.createdAt))
      .limit(1);
    if (last && last.at >= since) {
      return false;
    }
    // Not before `since`: were the sign-in server's clock ahead, each look would count as the first.
    const seen = sql<Date>`greatest(now(), ${since.toISOString()}::timestamptz)`;
    await recordAudit(tx, actor, { action, targetId: actor.id, details: {} }, seen);
    await queueSignInChange(tx, actor, action, since);
    return true;
  });
}
