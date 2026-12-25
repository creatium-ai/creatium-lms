import { sql } from 'drizzle-orm';

export const GIVE_UP_AFTER_HOURS = 12;

export const GIVE_UP_AT = sql`coalesce(give_up_at, now() + make_interval(hours => ${GIVE_UP_AFTER_HOURS}))`;

/**
 * Whether the row `alias` of the queue may be sent once it is time. It waits until its course is
 * published. Somebody added by hand or from a file hears of the LMS by their invite first; a
 * directory adds people who know of it.
 *
 * Each value is looked up by its key for one row, and never as a join or an `exists`: Postgres can
 * plan those for the queue as it was before thousands were added, and compare all with all.
 */
export const sendable = (alias: string) => {
  const q = sql.raw(alias);
  return sql`(${q}.ended_at is null and ${q}.state = 'waiting'
    and (select o.closed_at is null from organisations o where o.id = ${q}.organisation_id)
    and (${q}.course_id is null
      or (select c.published from courses c where c.id = ${q}.course_id))
    and (select u.status <> 'invited' or u.source = 'scim' or coalesce((
        select i.last_mail_outcome = 'sent' from person_invites i
        where i.user_id = u.id and i.cancelled_at is null and i.accepted_at is null), false)
      from users u where u.id = ${q}.user_id))`;
};

/** Whether the row `q` is of a kind this server can write. A newer one may have queued more. */
export const isKind = (kinds: readonly string[]) =>
  sql`q.kind = any (${sql.param([...kinds])}::text[])`;
