import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { isMuted } from '../notices/muted.js';
import { active } from '../notifications/send.js';
import { type CommunityMe } from './names.js';

const TITLE = 'New reply';
const MESSAGE = 'Somebody replied in a post you wrote or replied to.';

const NOT_MUTED = sql`not ${isMuted(
  { organisationId: sql`u.organisation_id`, userId: sql`u.id` },
  'community',
  'inbox',
)}`;

/** Whoever wrote the post, or a reply that is still there. */
const follows = (postId: string) => sql`exists (select 1 from community_posts x
  where x.organisation_id = u.organisation_id and x.author_id = u.id and x.deleted_at is null
    and (x.id = ${postId} or x.parent_id = ${postId}))`;

/**
 * One notice in the bell for a post, until it is read: later replies add none. One that was read is
 * new again. Its words name nobody and nothing, so nothing of a deleted post stays in it.
 */
export const tellOfReply = (tx: Transaction, writer: CommunityMe, postId: string) =>
  tx.execute(sql`with people as (
      select u.id, u.organisation_id from users u
      where u.organisation_id = ${writer.organisationId} and ${active} and u.id <> ${writer.id}
        and ${follows(postId)} and ${NOT_MUTED}),
    notice as (
      insert into notifications (organisation_id, title, message, audience, audience_name, sent_at,
        automatic, community_post_id)
      select ${writer.organisationId}::uuid, ${TITLE}, ${MESSAGE}, 'people', 'Who wrote in a post',
        now(), true, ${postId}::uuid
      where exists (select 1 from people)
      on conflict (community_post_id) where community_post_id is not null
        do update set sent_at = excluded.sent_at
      returning id)
    insert into notification_receipts as r (organisation_id, notification_id, user_id)
    select people.organisation_id, notice.id, people.id from people cross join notice
    on conflict (notification_id, user_id) do update set opened_at = null,
      sent_at = case when r.opened_at is null then r.sent_at else now() end,
      pushed_at = case when r.opened_at is null then r.pushed_at end`);
