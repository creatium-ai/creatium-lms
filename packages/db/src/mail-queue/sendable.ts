import { sql } from 'drizzle-orm';

/** What a person is told of a change to their own sign-in, one email a change. */
export const OWN_SIGN_IN = 'own_sign_in';

/** Why an email waits that needs a link, while no server has a web address for it. */
export const NO_WEB_ADDRESS = 'NO_WEB_ADDRESS';

export const GIVE_UP_AFTER_HOURS = 12;

export const GIVE_UP_AT = sql`coalesce(give_up_at, now() + make_interval(hours => ${GIVE_UP_AFTER_HOURS}))`;

/**
 * Whether what the row `alias` of the queue tells may be told now. Its course has to be published,
 * and its person active. Somebody added by hand or from a file hears of the LMS by their invite
 * first, and could not come in from another email once that one ran out. A changed address ends it
 * as well. A directory adds people who know of the LMS. Somebody from another LMS (`lti`) has no
 * address here.
 *
 * What warns of a change to a sign-in may always go out. Else somebody who takes over an account
 * could keep its owner from hearing of it, by having the person deactivated or the company closed.
 *
 * Each value is looked up by its key for one row, and never as a join or an `exists`: Postgres can
 * plan those for the queue as it was before thousands were added, and compare all with all.
 */
export const mayBeTold = (alias: string) => {
  const q = sql.raw(alias);
  return sql`(${q}.kind = ${OWN_SIGN_IN} or (
    (select o.closed_at is null from organisations o where o.id = ${q}.organisation_id)
    and (${q}.course_id is null
      or (select c.published from courses c where c.id = ${q}.course_id))
    and (select u.source <> 'lti' and (u.status = 'active' or (u.status = 'invited' and (u.source = 'scim' or coalesce((
        select i.last_mail_outcome = 'sent' and i.expires_at > now() from person_invites i
        where i.user_id = u.id and i.cancelled_at is null and i.accepted_at is null), false))))
      from users u where u.id = ${q}.user_id)))`;
};

/** Whether the row `alias` waits, and may be sent once it is time. */
export const sendable = (alias: string) => {
  const q = sql.raw(alias);
  return sql`(${q}.ended_at is null and ${q}.state = 'waiting' and ${mayBeTold(alias)})`;
};

/** Whether the row `q` is of a kind this server can write. A newer one may have queued more. */
export const isKind = (kinds: readonly string[]) =>
  sql`q.kind = any (${sql.param([...kinds])}::text[])`;
