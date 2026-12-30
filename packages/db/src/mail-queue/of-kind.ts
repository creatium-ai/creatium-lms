import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { mailQueue } from '../schema.js';
import { type Database } from '../sign-in.js';

// What the settings of one kind of email need of the queue.

/** By default also drop what a server took, so a refusal cannot put it back in the queue. */
export async function dropWaiting(
  tx: Transaction,
  organisationId: string,
  kind: string,
  { keepSending = false } = {},
): Promise<void> {
  await tx
    .delete(mailQueue)
    .where(
      and(
        eq(mailQueue.organisationId, organisationId),
        eq(mailQueue.kind, kind),
        keepSending ? eq(mailQueue.state, 'waiting') : isNull(mailQueue.endedAt),
      ),
    );
}

/** So many people, of the emails of the last week. */
export interface NotEmailed {
  /** Given up, or still tried again. Not somebody who is deactivated: they are to get none. */
  notSent: number;
  /** The mail server may have it, and never said so. It is not sent again. */
  unsure: number;
}

export async function countNotEmailed(
  db: Database,
  organisationId: string,
  ...kinds: [string, ...string[]]
): Promise<NotEmailed> {
  const { state, failure, giveUpAt, kind, createdAt, userId } = mailQueue;
  const people = sql`count(distinct ${userId})`;
  const givenUp = sql`${state} = 'failed' and ${failure} is distinct from 'DEACTIVATED'`;
  const notSent = sql`(${givenUp}) or (${state} = 'waiting' and ${giveUpAt} is not null)`;
  const [counted] = await db
    .select({
      notSent: sql<number>`(${people} filter (where ${notSent}))::int`,
      unsure: sql<number>`(${people} filter (where ${state} = 'unsure'))::int`,
    })
    .from(mailQueue)
    .where(
      and(
        eq(mailQueue.organisationId, organisationId),
        inArray(kind, kinds),
        sql`${createdAt} > now() - interval '7 days'`,
      ),
    );
  return counted;
}
