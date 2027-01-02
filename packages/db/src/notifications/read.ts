import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { holdOpenCompany } from '../company-access.js';
import { stillOpen } from '../courses/access.js';
import { NOTICES } from '../courses/join-notices.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { notificationReceipts as receipts, type notifications } from '../schema.js';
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
  requestsOf: string | null;
}
interface Page {
  after?: { at: string; id: string };
  limit: number;
}
interface Person {
  organisationId: string;
  id: string;
}
interface Reader extends Person {
  /** Whether they may say who gets a course. */
  answersRequests?: boolean;
}

/** The course whose requests the message is about. Nobody can send a message like it themselves. */
const requestsOf = ({ answersRequests = false }: Reader) => sql`(
  select c.id from courses c
  where ${answersRequests} and n.automatic and n.title=${NOTICES.toAnswer.title}
    and c.id=n.course_id and c.organisation_id=n.organisation_id and ${notDeletedIn('c')}
)`;

const before = (columns: SQL, { after }: Page) =>
  after ? sql`and (${columns}) < (${after.at}::timestamptz,${after.id}::uuid)` : sql``;

const adminOrder = sql`n.send_at,n.id`;
export function listNotifications(db: Database, organisationId: string, page: Page, id?: string) {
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
    where n.organisation_id=${organisationId} and not n.automatic ${id ? sql`and n.id=${id}` : sql``}
      ${before(adminOrder, page)}
    order by n.send_at desc,n.id desc limit ${page.limit}`,
  );
}

const learnerOrder = sql`r.sent_at,r.notification_id`;
export async function myNotifications(db: Database, person: Reader, page: Page) {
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
      ) as "courseId", ${requestsOf(person)} as "requestsOf"
    from notification_receipts r join notifications n
      on n.id=r.notification_id and n.organisation_id=r.organisation_id
    where r.organisation_id=${person.organisationId} and r.user_id=${person.id}
      ${before(learnerOrder, page)}
    order by r.sent_at desc,r.notification_id desc limit ${page.limit}`,
  );
  return rows.map(({ courseId, requestsOf: asked, ...row }) => ({
    ...row,
    ...(courseId && { courseId }),
    ...(asked && { requestsOf: asked }),
  }));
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
