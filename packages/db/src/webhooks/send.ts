import { and, eq, inArray, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { isStoppedTool } from '../addons/stopped.js';
import { openOrganisation } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { webhookDeliveries as deliveries, webhooks } from '../schema.js';
import { type Database } from '../sign-in.js';
import { syncsPeople } from './directory.js';
import { webhookPersonIds } from './person-ids.js';

/** Longer than a try takes, so only a server that stopped in the middle loses its turn. */
export const LEASE_MINUTES = 5;
/** The minutes after the first try, the second, and so on. The one after the last is the end. */
const WAITS = [1, 5, 30, 120, 360, 720, 1440];
/** Whatever was tried by then. Behind a long queue a message may be tried only once. */
const GIVE_UP_DAYS = 3;
/** How long a message that is over is kept, to look up how it went. */
const KEEP_DAYS = 30;

/** A message to send now, with what is needed to send it. No other server has it. */
export interface TakenDelivery {
  id: string;
  organisationId: string;
  webhookId: string;
  event: string;
  /** As the other system knows the person: see `webhookPersonIds`. */
  personId: string | null;
  courseId: string | null;
  courseTitle: string | null;
  certificateId: string | null;
  happenedAt: string;
  tries: number;
  url: string;
  sealedSecret: string;
  sealedWith: string;
  /** The secret before it, which signs too until then. */
  oldSealedSecret: string | null;
  oldSealedWith: string | null;
  oldSecretUntil: string | null;
}

export interface DeliveryOutcome {
  /** Left out when it arrived. */
  failure?: string;
  httpStatus?: number;
}

/**
 * Who may be told now: nobody while the company is closed, and not with the ids of a directory sync
 * that is not in use any more, and no add-on that is stopped. What is not sent waits, and is given up
 * like any other message. `addonHosts`: the hosts add-ons may have. Without them none is told.
 */
const mayBeTold = (addonHosts: readonly string[]) => sql`${openOrganisation(sql`w.organisation_id`)}
  and (not w.directory_ids or ${syncsPeople(sql`w.organisation_id`)})
  and not ${isStoppedTool(sql`w.tool_id`, addonHosts)}`;

/** The webhooks with something to send now. */
export const webhooksToSend = async (
  db: Database,
  addonHosts: readonly string[] = [],
): Promise<string[]> => {
  const found = await rowsOf<{ id: string }>(
    db,
    sql`select w.id::text as "id" from webhooks w
      where ${mayBeTold(addonHosts)} and exists (
        select 1 from webhook_deliveries d
        where d.webhook_id = w.id and d.ended_at is null and d.send_at <= now())
      order by random()`,
  );
  return found.map(({ id }) => id);
};

/** The company of each of these webhooks, by the id of the webhook. */
export async function companiesOfWebhooks(
  db: Database,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const { id, organisationId } = webhooks;
  const rows = await db
    .select({ id, organisationId })
    .from(webhooks)
    .where(inArray(id, [...ids]));
  return new Map(rows.map((row) => [row.id, row.organisationId]));
}

type TakenRow = Omit<TakenDelivery, 'personId'> & {
  userId: string | null;
  toolId: string | null;
  directoryIds: boolean;
};

const iso = (moment: SQL) =>
  sql`to_char(${moment} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * Takes the oldest that it is time for. The try is counted first, so a server that stops in the
 * middle leaves it to be tried again after the lease. The receiver knows it by its id.
 */
const takeRows = (
  db: Database,
  webhookId: string,
  limit: number,
  addonHosts: readonly string[],
): Promise<TakenRow[]> =>
  rowsOf<TakenRow>(
    db,
    sql`with due as materialized (
        select q.id from webhook_deliveries q
        where q.webhook_id = ${webhookId} and q.ended_at is null and q.send_at <= now()
        order by q.send_at limit ${limit} for update skip locked
      )
      update webhook_deliveries d set tries = d.tries + 1,
        send_at = now() + make_interval(mins => ${LEASE_MINUTES})
      from due, webhooks w
      where d.id = due.id and w.id = d.webhook_id and ${mayBeTold(addonHosts)}
      returning d.id::text as "id", d.organisation_id::text as "organisationId",
        d.webhook_id::text as "webhookId", d.event, d.user_id::text as "userId",
        d.course_id::text as "courseId", d.course_title as "courseTitle",
        d.certificate_id::text as "certificateId",
        ${iso(sql`d.happened_at`)} as "happenedAt",
        d.tries, w.tool_id::text as "toolId", w.directory_ids as "directoryIds", w.url, w.sealed_secret as "sealedSecret", w.sealed_with as "sealedWith",
        w.old_sealed_secret as "oldSealedSecret", w.old_sealed_with as "oldSealedWith",
        ${iso(sql`w.old_secret_until`)} as "oldSecretUntil"`,
  );

/** Takes them, each with the id its person has there. One about somebody who is gone is not sent. */
export async function takeWebhookDeliveries(
  db: Database,
  webhookId: string,
  limit: number,
  addonHosts: readonly string[] = [],
): Promise<TakenDelivery[]> {
  const rows = await takeRows(db, webhookId, limit, addonHosts);
  const people = new Set(rows.flatMap(({ userId }) => userId ?? []));
  const ids = rows.length === 0 ? undefined : await webhookPersonIds(db, rows[0], [...people]);
  return rows.flatMap(({ userId, ...row }) => {
    const personId = userId === null ? null : ids?.get(userId);
    return personId === undefined ? [] : { ...row, personId };
  });
}

/**
 * Writes how a try went. A test is tried once. Gives the row as it is then, or nothing when another
 * server has taken the message since, or its webhook is gone.
 */
export async function noteWebhookDelivery(
  db: Database,
  { id, tries, event }: Pick<TakenDelivery, 'id' | 'tries' | 'event'>,
  { failure, httpStatus }: DeliveryOutcome,
) {
  const wait = event === 'test' ? undefined : WAITS[tries - 1];
  const again = failure !== undefined && wait !== undefined;
  const ended = { state: failure === undefined ? ('sent' as const) : ('failed' as const) };
  const [row] = await db
    .update(deliveries)
    .set({
      httpStatus: httpStatus ?? null,
      failure: failure ?? null,
      ...(again
        ? { sendAt: sql`now() + make_interval(mins => ${wait})` }
        : { ...ended, endedAt: sql`now()` }),
    })
    .where(and(eq(deliveries.id, id), eq(deliveries.tries, tries), isNull(deliveries.endedAt)))
    .returning();
  return row as typeof row | undefined;
}

/** Ends what has waited for days, also of a company that is closed. Gives how many. */
export async function endLateWebhookDeliveries(db: Database): Promise<number> {
  const late = await rowsOf<{ id: string }>(
    db,
    sql`update webhook_deliveries set state = 'failed', ended_at = now(),
        failure = coalesce(failure, 'TOO_LATE')
      where id = any (array(select q.id from webhook_deliveries q
        where q.ended_at is null and q.created_at < now() - make_interval(days => ${GIVE_UP_DAYS})
          and q.send_at <= now()
        for update skip locked))
      returning id::text as "id"`,
  );
  return late.length;
}

export async function removeOldWebhookDeliveries(db: Database): Promise<void> {
  const old = sql`now() - make_interval(days => ${KEEP_DAYS})`;
  await db.delete(deliveries).where(lt(deliveries.endedAt, old));
}
