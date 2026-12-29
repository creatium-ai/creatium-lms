import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { sameAccount } from './account.js';
import { lockTurn } from './pause.js';
import { GIVE_UP_AT, mayBeTold, OWN_SIGN_IN, sendable } from './sendable.js';

/** Longer than sending one takes, so only a server that stopped in the middle loses its email. */
const LEASE_MINUTES = 5;

/** One email: all that waited for one person and is of one kind, or one change to their sign-in. */
export interface TakenEmail {
  claim: string;
  organisationId: string;
  userId: string;
  kind: string;
}

export interface WhichEmail {
  /** What this server can write. A newer one may have queued more kinds. */
  kinds: readonly string[];
  /**
   * Whether one that failed before goes first. By chance, so that neither those nor the new ones
   * wait until all of the others are sent.
   */
  retries?: boolean;
}

// The companies with something to send, found one by one in the index of what is not over.
const COMPANIES = sql`companies as (
    (select organisation_id as id from mail_queue where ended_at is null and not held
      order by organisation_id limit 1)
    union all
    select (select m.organisation_id from mail_queue m
      where m.ended_at is null and not m.held and m.organisation_id > c.id order by m.organisation_id limit 1)
    from companies c where c.id is not null
  )`;

/** Give each kind a chance even when another has a long head start. */
function shuffled(kinds: readonly string[]): string[] {
  const order = [...kinds];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * Whether another email of that kind is on its way to the person of the row `q`. The next one waits
 * until it is known how that went, as what it says can depend on it. A change to a sign-in also
 * waits for each earlier one, so that they arrive in order. It is about the account, so those that
 * were made in another company count too. Right only under the lock of the turn.
 * Looked up by the person, for the reason `sendable` gives.
 */
const MUST_WAIT = sql`coalesce(case when q.kind = ${OWN_SIGN_IN}
  then (select true from mail_queue m where m.user_id = any (${sameAccount(sql`q.user_id`)})
    and m.kind = q.kind and m.ended_at is null
    and (m.state = 'sending' or (m.created_at, m.id) < (q.created_at, q.id)) limit 1)
  else (select true from mail_queue m where m.user_id = q.user_id
    and m.kind = q.kind and m.state = 'sending' limit 1) end, false)`;

/**
 * Sort the turns first so the search can stop at the first match. Within each kind the index
 * gives the oldest first. Skip locked rows so nobody waits for a change to a person or a course.
 *
 * With it goes all else that waits for the person, also what is new and for later. What failed
 * before keeps its own time: new ones must not use up its tries. A change to a sign-in goes alone.
 */
async function takeOne(
  tx: Transaction,
  after: string,
  { kinds, retries = Math.random() < 0.5 }: WhichEmail,
): Promise<TakenEmail | undefined> {
  const [taken] = await rowsOf<TakenEmail>(
    tx,
    sql`with recursive ${COMPANIES}, turns as (
        select c.id > ${after}::uuid as ahead, c.id, k.place, k.tried, one.kind, one.nr
        from companies c
        cross join (values (1, ${retries}::boolean), (2, not ${retries}::boolean)) k(place, tried)
        cross join unnest(${sql.param(shuffled(kinds))}::text[]) with ordinality as one(kind, nr)
        order by ahead desc, c.id, k.place, one.nr
      ), first as (
        select found.* from turns t
        cross join lateral (select q.id, q.user_id, q.kind from mail_queue q
          where q.organisation_id = t.id and not q.held and (q.tries > 0) = t.tried and q.send_at <= now()
            and q.kind = t.kind and ${sendable('q')} and not ${MUST_WAIT}
          order by q.send_at limit 1 for update of q skip locked) found
        order by t.ahead desc, t.id, t.place, t.nr limit 1
      ), claimed as (select gen_random_uuid() as claim)
      update mail_queue t set state = 'sending', claim = claimed.claim,
        send_at = now() + make_interval(mins => ${LEASE_MINUTES}), give_up_at = ${GIVE_UP_AT}
      from first, claimed
      where t.user_id = first.user_id and t.kind = first.kind and ${sendable('t')}
        and (t.kind <> ${OWN_SIGN_IN} or t.id = first.id)
        and (t.tries = 0 or t.send_at <= now())
      returning t.claim::text as "claim", t.organisation_id::text as "organisationId",
        t.user_id::text as "userId", t.kind`,
  );
  return taken;
}

/**
 * Takes one email to send. No other server gets it, not even if this one never says how it went.
 * None while sending is paused.
 */
export function takeEmail(db: Database, which: WhichEmail): Promise<TakenEmail | undefined> {
  return db.transaction(async (tx) => {
    const { after, paused } = await lockTurn(tx);
    const taken = paused ? undefined : await takeOne(tx, after, which);
    if (taken) {
      await tx.execute(
        sql`update mail_queue_turn set after_organisation_id = ${taken.organisationId}`,
      );
    }
    return taken;
  });
}

/**
 * Puts back what may not be told any more since the email was taken, as its course is not published
 * now, or its person was deactivated. It is held, and goes out once it may. Writers get this from
 * `readForEmail`.
 */
export async function putBackEmails(db: Database, { claim }: TakenEmail): Promise<void> {
  await db.execute(sql`update mail_queue q set state = 'waiting', claim = null, held = true,
      send_at = now(), give_up_at = null
    where q.claim = ${claim} and q.state = 'sending' and not ${mayBeTold('q')}`);
}

/**
 * Reads what an email says, right before it is sent. First it puts back what may not be told any
 * more, so the email is about what is left of the claim.
 *
 * Both see the same moment, so each thing is either told of as it was then, or waits. When the rows
 * of the queue are changed meanwhile this fails, and the email is tried again.
 */
export const readForEmail = <T>(
  db: Database,
  taken: TakenEmail,
  read: (tx: Transaction) => Promise<T>,
): Promise<T> =>
  db.transaction(
    async (tx) => {
      await putBackEmails(tx, taken);
      return read(tx);
    },
    { isolationLevel: 'repeatable read' },
  );
