import { emailSent, takeEmail, type TakenEmail } from '../../mail-queue/index.js';
import { giveDue } from '../../due-reminders/__tests__/world.js';
import { type Team } from '../../due-reminders/__tests__/managers.js';
import { seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { chooseNotice, type Notice } from '../index.js';

const CHANNEL = {
  course_assigned: 'email',
  course_due: 'email',
  team_late: 'email',
  team_finished: 'email',
  message: 'phone',
  community: 'inbox',
} as const satisfies Record<Notice, string>;

/** Somebody turns one notice on or off for themselves. */
export const choose = (
  db: TestDb,
  { org, userId }: { org: string; userId: string },
  notice: Notice,
  on: boolean,
) =>
  chooseNotice(
    db,
    { organisationId: org, id: userId, requestId: 'req-notices' },
    { notice, channel: CHANNEL[notice], on },
  );

/** Two people of one company, each with a course that is due tomorrow. */
export async function twoWithDue(db: TestDb, org: string) {
  const [quiet, other] = [
    await seedPerson(db, org, { status: 'active' }),
    await seedPerson(db, org, { status: 'active' }),
  ];
  for (const userId of [quiet, other]) {
    await giveDue(db, { org, userId }, 1);
  }
  return { quiet, other };
}

/** Everyone an email of this kind is taken for, and what its writer reads for each. */
export async function readAll<T>(
  db: TestDb,
  kind: string,
  read: (email: TakenEmail) => Promise<T | undefined>,
): Promise<[userId: string, hasLetter: boolean][]> {
  const found: [string, boolean][] = [];
  const next = () => takeEmail(db, { kinds: [kind] });
  for (let email = await next(); email; email = await next()) {
    found.push([email.userId, (await read(email)) !== undefined]);
    await emailSent(db, email);
  }
  return found;
}

export const managerOf = ({ org, manager }: Team) => ({ org, userId: manager });
