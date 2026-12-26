import { eq } from 'drizzle-orm';
import { joinUnit } from '../../__tests__/enrolment-rules.js';
import { seedPerson, seedUnit, type TestDb } from '../../__tests__/test-db.js';
import { takeEmail } from '../../mail-queue/index.js';
import { dueReminderSettings, roleAssignments } from '../../schema.js';
import { queueReminders } from '../look.js';
import { TEAM_LATE } from '../settings.js';
import { companyWithReminders, giveDue } from './world.js';

export const monday = (weeksAgo = 0) => {
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7) - 7 * weeksAgo);
  return day;
};

/** The first look this week, with one late person and one manager. */
export async function team(db: TestDb) {
  const { org, someone } = await companyWithReminders(db);
  const unit = await seedUnit(db, org);
  const manager = await seedPerson(db, org, { status: 'active', displayName: 'Kim' });
  const role = (userId: string, role: string, orgUnitId?: string, source = 'manual') =>
    db.insert(roleAssignments).values({ organisationId: org, userId, role, orgUnitId, source });
  const join = (userId: string, id = unit, source?: string) =>
    joinUnit(db, { organisationId: org, userId }, id, source);
  const give = (userId: string, title: string, days = 30) =>
    giveDue(db, { org, userId, title }, -days);
  const settings = (values: Partial<typeof dueReminderSettings.$inferInsert>) =>
    db.update(dueReminderSettings).set(values).where(eq(dueReminderSettings.organisationId, org));
  await settings({ managersSince: monday(2), lookedAt: monday(1) });
  await role(manager, 'manager', unit);
  await join(someone);
  const course = await give(someone, 'First aid');
  const look = () => queueReminders(db, org);
  const take = async () => {
    await look();
    const email = await takeEmail(db, { kinds: [TEAM_LATE] });
    if (!email) {
      throw new Error('Missing manager email');
    }
    return email;
  };
  return { org, unit, manager, someone, course, role, join, give, settings, look, take };
}

export type Team = Awaited<ReturnType<typeof team>>;
