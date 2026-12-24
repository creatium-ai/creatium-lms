import { and, eq, exists, gt, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { personInvites, users } from '../schema.js';

/** Live: neither cancelled nor accepted. It may have run out, which a new link mends. */
export const isLive = and(isNull(personInvites.cancelledAt), isNull(personInvites.acceptedAt));

const liveOf = (userId: string) => and(eq(personInvites.userId, userId), isLive);

/** Ends the person's invite for good. A later one is a new row. */
export async function cancelLiveInvite(
  tx: Transaction,
  userId: string,
  when?: SQL,
): Promise<boolean> {
  const [ended] = await tx
    .update(personInvites)
    .set({ cancelledAt: sql`now()` })
    .where(and(liveOf(userId), when))
    .returning({ id: personInvites.id });
  return ended !== undefined;
}

// An earlier link must not set the first password for an account with a new role.
// A link issued with the role in this transaction is already for that access.
export function cancelEarlierInvite(tx: Transaction, userId: string, issuedInviteId?: string) {
  const waiting = tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.status, 'invited'), isNull(users.externalId)));
  const earlier = issuedInviteId === undefined ? undefined : ne(personInvites.id, issuedInviteId);
  return cancelLiveInvite(tx, userId, and(exists(waiting), earlier));
}

/**
 * A link went to the address the person had then, and must not open for whoever reads mail there
 * once the address is changed. The invite stays, so it can be sent again to the new one. The hash
 * is replaced by one no link has: the link is dead whatever two clocks say about the time.
 */
export async function expireLiveInvite(
  tx: Transaction,
  userId: string,
  changed: readonly string[],
): Promise<void> {
  if (!changed.includes('email')) {
    return;
  }
  await tx
    .update(personInvites)
    .set({
      expiresAt: sql`now()`,
      tokenHash: sql`encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex')`,
    })
    .where(liveOf(userId));
}

/**
 * Marks the invite the person was waiting on as accepted, at their first sign-in. One that ran
 * out is left as it is: they did not come in through it. Answers its id, or nothing. With a hash
 * it must still be the invite of that very link.
 */
export async function acceptLiveInvite(
  tx: Transaction,
  userId: string,
  tokenHash?: string,
): Promise<string | undefined> {
  const [accepted] = await tx
    .update(personInvites)
    .set({ acceptedAt: sql`now()` })
    .where(
      and(
        liveOf(userId),
        gt(personInvites.expiresAt, sql`now()`),
        tokenHash === undefined ? undefined : eq(personInvites.tokenHash, tokenHash),
      ),
    )
    .returning({ id: personInvites.id });
  return accepted?.id;
}
