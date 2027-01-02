import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { type CommunityMe } from '../community/names.js';
import { mayRead } from '../community/space.js';
import { holdOpenCompany } from '../company-access.js';
import { stillOpen } from '../courses/access.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { otherIn, shownName } from '../messages/names.js';
import { notificationReceipts as receipts, type notifications } from '../schema.js';
import { hasText } from '../search-text.js';
import type { Database } from '../sign-in.js';

type Kind = typeof notifications.$inferSelect.audience;
export interface AdminNotificationRow {
  id: string;
  title: string;
  audience: { kind: Kind; name: string };
  sendAt: string;
  state: 'scheduled' | 'sent';
  recipients: number;
  opened: number;
  reminder?: boolean;
}
interface LearnerRow {
  id: string;
  title: string;
  message: string;
  when: string;
  opened: boolean;
  courseId: string | null;
  from: string | null;
  conversationId: string | null;
  communityPostId: string | null;
}
interface Page {
  after?: { at: string; id: string };
  limit: number;
  /** What a person typed, looked for in the title and the message. */
  search?: string;
}
type Person = CommunityMe;

const before = (columns: SQL, { after }: Page) =>
  after ? sql`and (${columns}) < (${after.at}::timestamptz,${after.id}::uuid)` : sql``;

const holds = ({ search }: Page) =>
  search === undefined
    ? sql``
    : sql`and (${hasText(sql`n.title`, search)} or ${hasText(sql`n.message`, search)})`;

const adminOrder = sql`n.send_at,n.id`;
export function listNotifications(
  db: Database,
  organisationId: string,
  { id, ...page }: Page & { id?: string },
) {
  return rowsOf<AdminNotificationRow>(
    db,
    sql`
    select n.id,n.title,n.reminder,jsonb_build_object('kind',n.audience,'name',n.audience_name) as audience,
      ${timeText(sql`n.send_at`)} as "sendAt",
      case when n.sent_at is null then 'scheduled' else 'sent' end as state,
      counts.recipients,counts.opened
    from notifications n
    cross join lateral (
      select count(*)::int as recipients,count(r.opened_at)::int as opened
      from notification_receipts r
      where r.organisation_id=n.organisation_id and r.notification_id=n.id
    ) counts
    where n.organisation_id=${organisationId} and not n.automatic
      and n.conversation_id is null ${id ? sql`and n.id=${id}` : sql``}
      ${holds(page)} ${before(adminOrder, page)}
    order by n.send_at desc,n.id desc limit ${page.limit}`,
  );
}

/** The name of who wrote is looked up now, and never kept in the notice. */
const toNotice = ({ courseId, conversationId, communityPostId, from, ...row }: LearnerRow) => ({
  ...row,
  ...(courseId && { courseId }),
  ...(communityPostId && { communityPostId }),
  ...(conversationId && { conversationId, ...(from && { message: `From ${from}` }) }),
});

const learnerOrder = sql`r.sent_at,r.notification_id`;
export async function myNotifications(db: Database, person: Person, page: Page) {
  const rows = await rowsOf<LearnerRow>(
    db,
    sql`
    select n.id,n.title,n.message,${timeText(sql`r.sent_at`)} as "when",
      r.opened_at is not null as opened, (
        select c.id from courses c join enrolments e
          on e.course_id=c.id and e.organisation_id=c.organisation_id
        where c.organisation_id=r.organisation_id and c.id=n.course_id
          and c.published and ${notDeletedIn('c')} and e.user_id=r.user_id
          and e.removed_at is null and ${stillOpen()}
      ) as "courseId", n.conversation_id as "conversationId", ${shownName(sql`p`)} as "from", (
        select p.id from community_posts p where p.id=n.community_post_id and ${mayRead(person)}
      ) as "communityPostId"
    from notification_receipts r join notifications n
      on n.id=r.notification_id and n.organisation_id=r.organisation_id
    left join message_conversations m
      on m.id=n.conversation_id and m.organisation_id=n.organisation_id
    left join users p on p.organisation_id=m.organisation_id and p.id=${otherIn(person.id)}
    where r.organisation_id=${person.organisationId} and r.user_id=${person.id}
      ${holds(page)} ${before(learnerOrder, page)}
    order by r.sent_at desc,r.notification_id desc limit ${page.limit}`,
  );
  return rows.map(toNotice);
}

const mine = (person: Person) =>
  and(eq(receipts.organisationId, person.organisationId), eq(receipts.userId, person.id));
const unopened = (person: Person) => and(mine(person), isNull(receipts.openedAt));

export const countUnopened = (db: Database, person: Person) =>
  db.$count(receipts, unopened(person));

// What a company moves is copied while it is closed, so nothing may change after that.
export function openNotification(db: Database, person: Person, id: string) {
  return db.transaction(async (tx) => {
    await holdOpenCompany(tx, person.organisationId, 'share');
    const [found] = await tx
      .update(receipts)
      .set({ openedAt: sql`coalesce(${receipts.openedAt},now())` })
      .where(and(mine(person), eq(receipts.notificationId, id)))
      .returning({ id: receipts.notificationId });
    return Boolean(found);
  });
}

export function openAllNotifications(db: Database, person: Person) {
  return db.transaction(async (tx) => {
    await holdOpenCompany(tx, person.organisationId, 'share');
    await tx
      .update(receipts)
      .set({ openedAt: sql`now()` })
      .where(unopened(person));
  });
}
