import { sql } from 'drizzle-orm';
import { attempts, sessionDates, sessionSignUps } from '../schema.js';
import { type Database } from '../sign-in.js';

const HOUR = 60 * 60 * 1000;

/** A date of a classroom session, in three days unless `inHours` says otherwise. */
export async function seedSessionDate(
  db: Database,
  {
    inHours = 72,
    ...values
  }: { organisationId: string; itemId: string; inHours?: number } & Partial<
    typeof sessionDates.$inferInsert
  >,
): Promise<string> {
  const startsAt = new Date(Date.now() + inHours * HOUR);
  const [date] = await db
    .insert(sessionDates)
    .values({
      startsAt,
      endsAt: new Date(startsAt.getTime() + 2 * HOUR),
      timeZone: 'Europe/Berlin',
      place: 'Room 4',
      ...values,
    })
    .returning();
  return date.id;
}

interface On {
  organisationId: string;
  enrolmentId: string;
  itemId: string;
  dateId: string;
}

/** Someone's attempt at the lesson, with a place on the date. */
export async function seedSignUp(
  db: Database,
  {
    organisationId,
    enrolmentId,
    itemId,
    dateId,
    ...values
  }: On & Partial<typeof sessionSignUps.$inferInsert>,
): Promise<{ attemptId: string; signUpId: string }> {
  const [attempt] = await db
    .insert(attempts)
    .values({
      organisationId,
      enrolmentId,
      itemId,
      // The first number is for the course itself.
      number: sql`(select coalesce(max(a.number), 1) + 1 from attempts a
        where a.enrolment_id = ${enrolmentId})`,
    })
    .returning();
  const [signUp] = await db
    .insert(sessionSignUps)
    .values({ organisationId, dateId, attemptId: attempt.id, state: 'going', ...values })
    .returning();
  return { attemptId: attempt.id, signUpId: signUp.id };
}
