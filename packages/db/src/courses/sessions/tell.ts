import { sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { sendIfDue } from '../../notifications/send.js';
import { notificationPeople, notifications } from '../../schema.js';
import { rowsOf } from '../raw.js';
import { isOpen } from '../items/opening.js';
import { mayAttend, type SessionDateRow, type SignUpRow } from './rows.js';

const MAX_MESSAGE = 300;
const MAX_LESSON = 120;

/** When it starts, in the zone it was planned in, with that zone named. */
export const spokenTime = ({ startsAt, timeZone }: Pick<SessionDateRow, 'startsAt' | 'timeZone'>) =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone,
  })
    .format(startsAt)
    // Newer versions of ICU put a narrow space before AM and PM.
    .replaceAll('\u202f', ' ');

/** Never cut through the middle of a character that takes two places. */
function shortened(text: string, most: number): string {
  if (text.length <= most) {
    return text;
  }
  const cut = text.slice(0, most - 1).replace(/[\uD800-\uDBFF]$/, '');
  return `${cut.trimEnd()}…`;
}

export const spokenLesson = (title: string): string => `"${shortened(title, MAX_LESSON)}"`;

interface News {
  organisationId: string;
  courseId: string;
  title: string;
  message: string;
  userIds: readonly string[];
}

/**
 * Tells people through the notifications of the company. It sends no email, and on a phone it
 * waits for the day as any other. An author did not write it, so it is not one of their twenty.
 */
export async function tell(tx: Transaction, { userIds, message, ...news }: News): Promise<void> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) {
    return;
  }
  const { organisationId } = news;
  const [row] = await tx
    .insert(notifications)
    .values({
      ...news,
      message: shortened(message, MAX_MESSAGE),
      // So it is not among the messages that admins sent.
      automatic: true,
      audience: 'people',
      audienceName: ids.length === 1 ? '1 person' : `${ids.length} people`,
    })
    .returning({ id: notifications.id });
  await tx
    .insert(notificationPeople)
    .values(ids.map((userId) => ({ organisationId, notificationId: row.id, userId })));
  await sendIfDue(tx, organisationId, row.id);
}

/**
 * Everyone on a date who can still come: with a place, waiting, or only one of these. `opens`:
 * only those who can open the lesson now.
 */
export async function peopleOn(
  tx: Transaction,
  dateId: string,
  state?: SignUpRow['state'],
  opens = false,
): Promise<string[]> {
  const rows = await rowsOf<{ userId: string }>(
    tx,
    sql`select e.user_id::text as "userId" from session_sign_ups s
        join attempts a on a.id = s.attempt_id
        join enrolments e on e.id = a.enrolment_id
        join users u on u.id = e.user_id
        join session_dates d on d.id = s.date_id
        join course_items i on i.id = d.item_id
        where s.date_id = ${dateId} and ${mayAttend}
          ${state === undefined ? sql`` : sql`and s.state = ${state}`}
          ${opens ? sql`and ${isOpen()}` : sql``}`,
  );
  return rows.map(({ userId }) => userId);
}
