import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedEnrolment, unnamed, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { auditEvents, enrolments } from '../../schema.js';
import { changeByHand, enrolByHand } from '../enrol-by-hand.js';

const url = process.env.TEST_POSTGRES_URL;
const APRIL = new Date('2990-04-10T23:59:59.000Z');
const MAY = new Date('2990-05-10T23:59:59.000Z');

const WRITERS = [
  ['changes it', changeByHand, 'changed'],
  ['enrolls them again', enrolByHand, 'enrolled'],
] as const;

describe.runIf(url)('two admins who move one due date at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;
  let who: SeededEnrolment;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'due_races');
    db = real.db as unknown as TestDb;
  });
  afterAll(async () => {
    await real.close();
  });
  beforeEach(async () => {
    org = await seedOrganisation(db);
    who = await seedEnrolment(db, org);
  });

  const asked = () => ({ courseId: who.courseId, userId: who.userId, dueWas: null });
  const first = (other: TestDb) =>
    changeByHand(partOf(other), unnamed(org), { ...asked(), dueAt: APRIL });
  const dueNow = async () =>
    (await db.select().from(enrolments).where(eq(enrolments.id, who.id)))[0].dueAt;
  const records = async () =>
    (await db.select().from(auditEvents).where(eq(auditEvents.organisationId, org))).length;

  describe.each(WRITERS)('the second one %s', (_what, write, ok) => {
    const second = (dueAt: Date) => async () =>
      (await write(db, unnamed(org), { ...asked(), dueAt })).status;

    it('waits for the first, and is refused because they saw no date', async () => {
      expect(await whileChanging(real, first, second(MAY))).toBe('due_moved');
      expect(await dueNow()).toEqual(APRIL);
      expect(await records()).toBe(1);
    });

    it('waits for the first, and is fine with the same date', async () => {
      expect(await whileChanging(real, first, second(APRIL))).toBe(ok);
      expect(await records()).toBe(1);
    });
  });
});
