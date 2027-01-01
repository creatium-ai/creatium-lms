import { and, eq, sql, type SQL } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { openScene, stillAllowed } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { messageReports, type ReportedLine } from '../schema.js';
import { type Database } from '../sign-in.js';
import { holdConversation } from './mine.js';
import { shownName, type Me } from './names.js';
import { holdSender, MESSAGE_LIMITS } from './send.js';

/** How many messages before the reported one an admin sees with it. */
export const LINES_BEFORE = 5;
const SHOWN = 50;

async function overLimit(tx: Transaction, me: Me): Promise<boolean> {
  const count = await tx.$count(
    messageReports,
    and(
      eq(messageReports.organisationId, me.organisationId),
      eq(messageReports.reporterId, me.id),
      sql`${messageReports.createdAt} > now() - interval '1 day'`,
    ),
  );
  return count >= MESSAGE_LIMITS.reportsInDay;
}

/** Copies the message and the few before it. Only what the other one wrote can be reported. */
const copyLines = (
  tx: Transaction,
  me: Me,
  { conversationId, messageId }: { conversationId: string; messageId: string },
) =>
  rowsOf<{ id: string }>(
    tx,
    sql`insert into message_reports (organisation_id, message_id, reporter_id, lines)
      select x.organisation_id, x.id, ${me.id}::uuid, (
        select jsonb_agg(jsonb_build_object('byReporter', l.sender_id = ${me.id}, 'text', l.body,
          'at', ${timeText(sql`l.created_at`)}) order by l.created_at, l.id)
        from (select * from messages b where b.conversation_id = x.conversation_id
            and b.organisation_id = x.organisation_id and b.deleted_at is null
            and (b.created_at, b.id) <= (x.created_at, x.id)
          order by b.created_at desc, b.id desc limit ${LINES_BEFORE + 1}) l)
      from messages x where x.id = ${messageId} and x.conversation_id = ${conversationId}
        and x.organisation_id = ${me.organisationId} and x.sender_id <> ${me.id}
        and x.deleted_at is null
      on conflict (message_id, reporter_id) do update set message_id = excluded.message_id
      returning id`,
  );

/** Shows one message to the admins. Asked again, it changes nothing. */
export function reportMessage(
  db: Database,
  me: Me,
  given: { conversationId: string; messageId: string },
): Promise<'reported' | 'not_found' | 'limit'> {
  return db.transaction(async (tx) => {
    // Before the conversation, as when a message is sent.
    await holdSender(tx, me);
    if (!(await holdConversation(tx, me, given.conversationId))) {
      return 'not_found';
    }
    if (await overLimit(tx, me)) {
      return 'limit';
    }
    return (await copyLines(tx, me, given)).length > 0 ? 'reported' : 'not_found';
  });
}

interface ReportPerson {
  id: string;
  name: string | null;
}
export interface MessageReportRow {
  id: string;
  reporter: ReportPerson;
  /** Who wrote the message. */
  about: ReportPerson;
  at: string;
  lines: ReportedLine[];
}

/** An admin never sees a report about their own message: another admin has to look at it. */
const reportsFor = (admin: Me): SQL => sql`message_reports p
  join messages x on x.id = p.message_id and x.organisation_id = p.organisation_id
  where p.organisation_id = ${admin.organisationId} and x.sender_id <> ${admin.id}`;

export async function countMessageReports(db: Database, admin: Me): Promise<number> {
  const [row] = await rowsOf<{ count: number }>(
    db,
    sql`select count(*)::int as count from ${reportsFor(admin)}`,
  );
  return row.count;
}

const named = (person: SQL): SQL => sql`(select jsonb_build_object('id', u.id,
  'name', ${shownName(sql`u`)}) from users u
  where u.id = ${person} and u.organisation_id = p.organisation_id)`;

const readReports = (tx: Transaction, admin: Me): Promise<MessageReportRow[]> =>
  rowsOf<MessageReportRow>(
    tx,
    sql`select p.id, ${named(sql`p.reporter_id`)} as reporter, ${named(sql`x.sender_id`)} as about,
        ${timeText(sql`p.created_at`)} as at, p.lines
      from ${reportsFor(admin)} order by p.created_at, p.id limit ${SHOWN}`,
  );

/**
 * The oldest first. The only way for an admin to read what people wrote to each other, so the log
 * says that they did, and never who or what it was about. An empty list shows nothing.
 */
export const listMessageReports = (db: Database, admin: PeopleActor): Promise<MessageReportRow[]> =>
  db.transaction(async (tx) => {
    const reports = await readReports(tx, admin);
    if (reports.length > 0) {
      await recordAudit(tx, admin, {
        action: 'messages.reports_read',
        targetId: admin.organisationId,
        details: {},
      });
    }
    return reports;
  });

/** Closes a report. The copy goes with it, and the log only says that one was closed. */
export function closeMessageReport(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
): Promise<'closed' | 'not_allowed' | 'not_found'> {
  return db.transaction(async (tx) => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return 'not_allowed';
    }
    await holdOpenCompany(tx, actor.organisationId, 'share');
    if (!(await stillAllowed(scene))) {
      return 'not_allowed';
    }
    const closed = await rowsOf<{ id: string }>(
      tx,
      sql`delete from message_reports where id = ${id}
        and id in (select p.id from ${reportsFor(actor)}) returning id`,
    );
    if (closed.length === 0) {
      return 'not_found';
    }
    await recordAudit(tx, actor, {
      action: 'messages.report_closed',
      targetId: actor.organisationId,
      details: {},
    });
    return 'closed';
  });
}
