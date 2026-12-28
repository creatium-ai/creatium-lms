import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedEnrolment, stored, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import { auditEvents } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { markComplete, takeBackMark, type Mark } from '../completion-mark.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const FIRST = { day: '2026-12-01', reason: 'Attended the class on site' };
const SECOND = { day: '2026-12-03', reason: 'Signed the attendance list' };
const THIRD = { day: '2026-12-04', reason: 'Class on site' };
const REFUSED = { status: 'mark_changed' };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('changes of one mark at the same moment', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  let db: TestDb;
  let actor: AuditActor;
  let who: SeededEnrolment;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'mark_seen');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());
  beforeEach(async () => {
    const org = await seedOrganisation(db);
    actor = { id: null, organisationId: org, requestId: null };
    who = await seedEnrolment(db, org);
  });

  const mark = (given: Mark, was: Mark | null) => (on: Database) =>
    markComplete(on, actor, { ...who, ...given, was });
  const undo = (was: Mark) => (on: Database) => takeBackMark(on, actor, { ...who, was });
  const held = (change: (on: Database) => Promise<unknown>) => (other: TestDb) =>
    change(partOf(other));
  const records = async () =>
    (await db.select().from(auditEvents).where(eq(auditEvents.targetId, who.userId))).length;
  const reasonNow = async () => (await stored.enrolment(db, who.id)).completedReason;

  it('the second of two marks is told of the first', async () => {
    const second = await whileChanging(real, held(mark(FIRST, null)), () => mark(SECOND, null)(db));
    expect(second).toEqual(REFUSED);
    expect(await reasonNow()).toBe(FIRST.reason);
    expect(await records()).toBe(1);
  });

  it('the same mark twice is one', async () => {
    const second = await whileChanging(real, held(mark(FIRST, null)), () => mark(FIRST, null)(db));
    expect(second).toMatchObject({ status: 'marked', changed: false });
    expect(await records()).toBe(1);
  });

  it('an undo leaves a mark that was made anew', async () => {
    await mark(FIRST, null)(db);
    const anew = async (on: Database) => {
      await undo(FIRST)(on);
      await mark(SECOND, null)(on);
    };
    expect(await whileChanging(real, held(anew), () => undo(FIRST)(db))).toEqual(REFUSED);
    expect(await reasonNow()).toBe(SECOND.reason);
    expect(await records()).toBe(3);
  });

  it('a mark is not put over an undo that was not seen', async () => {
    await mark(FIRST, null)(db);
    const put = await whileChanging(real, held(undo(FIRST)), () => mark(SECOND, FIRST)(db));
    expect(put).toEqual(REFUSED);
    expect(await reasonNow()).toBeNull();
  });

  it('two undos are one', async () => {
    await mark(FIRST, null)(db);
    const second = await whileChanging(real, held(undo(FIRST)), () => undo(FIRST)(db));
    expect(second).toMatchObject({ status: 'taken_back', changed: false });
    expect(await records()).toBe(2);
  });

  it('at any moment, one of a new mark and an undo is told of the other', async () => {
    for (let round = 0; round < 20; round += 1) {
      const org = actor.organisationId;
      who = await seedEnrolment(db, org);
      await mark(FIRST, null)(db);
      const both = [mark(THIRD, FIRST)(db), undo(FIRST)(db)];
      const results = await Promise.all(round % 2 ? both : both.reverse());
      expect(results.filter(({ status }) => status === 'mark_changed')).toHaveLength(1);
      expect(await records()).toBe(2);
    }
  });
});
