import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  seedCourse,
  seedEnrolment,
  stored,
  type SeededEnrolment,
} from '../../__tests__/course-seeds.js';
import { seedRule, standing } from '../../__tests__/enrolment-rules.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor, type Transaction } from '../../audit.js';
import { type Database } from '../../sign-in.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { holdAttempt } from '../items/total.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const MARK = { day: '2026-12-01', reason: 'Attended the class on site' };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a course finished but not saved yet', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  let db: TestDb;
  let actor: AuditActor;
  let who: SeededEnrolment;
  let attemptId: string;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'mark_holds');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());
  beforeEach(async () => {
    const org = await seedOrganisation(db);
    actor = { id: null, organisationId: org, requestId: null };
    who = await seedEnrolment(db, org);
    const launched = await launchCourse(db, who);
    attemptId = 'attempt' in launched ? launched.attempt.id : '';
  });

  const mark = () => markComplete(db, actor, { ...who, ...MARK });
  const finish = async (on: TestDb) => {
    const finished = await confirmCompletion(partOf(on), { ...who, attemptId });
    expect(finished).toMatchObject({ status: 'ok' });
  };
  /** The enrolment has the date of the person's own attempt, and no mark. */
  async function expectOwnDate() {
    const [{ completedAt }] = await stored.attemptsOf(db, who.id);
    expect(completedAt).toBeInstanceOf(Date);
    const now = await stored.enrolment(db, who.id);
    expect(now).toMatchObject({ completedAt, completedReason: null, completedDay: null });
    return now;
  }

  it('is not written over by a mark, which waits for it', async () => {
    expect(await whileChanging(real, finish, mark)).toEqual({ status: 'completed' });
    await expectOwnDate();
  });

  it('is waited for when a mark is undone, so the course after it stays', async () => {
    const org = actor.organisationId;
    const next = await seedCourse(db, org);
    await seedRule(db, org, next, { kind: 'course', afterCourseId: who.courseId });
    await mark();
    // A lesson holds the course's attempt before it writes that the course is finished.
    const begin = (on: Database) => holdAttempt(on as Transaction, sql`${attemptId}::uuid`);
    const undone = await whileChanging(real, begin, () => takeBackMark(db, actor, who), finish);
    const { completedAt } = await expectOwnDate();
    expect(undone).toMatchObject({ status: 'taken_back', enrolment: { completedAt } });
    expect(await standing(db, next)).toEqual([who.userId]);
  });
});
