import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import { seedRule, standing } from '../../__tests__/enrolment-rules.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import { createEnrolmentRule, deleteEnrolmentRule } from '../../enrolment-rules/index.js';
import { lockRules } from '../../enrolment-rules/due.js';
import { enrolments } from '../../schema.js';
import { markComplete, takeBackMark } from '../completion-mark.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 15;
const MARK = { day: '2026-03-02', reason: 'Attended the class on site' };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a mark while rules are changed or applied', { timeout: 120_000 }, () => {
  let real: RealPostgres;
  let db: TestDb;
  let actor: AuditActor;
  let who: SeededEnrolment;
  let next: string;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'mark_next_course');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());
  beforeEach(async () => {
    actor = { id: null, organisationId: await seedOrganisation(db), requestId: null };
    await newRound();
  });

  async function newRound() {
    who = await seedEnrolment(db, actor.organisationId);
    next = await seedCourse(db, actor.organisationId);
  }
  const after = () => ({ kind: 'course', afterCourseId: who.courseId }) as const;
  const mark = () => markComplete(db, actor, { ...who, ...MARK });
  const takeBack = () => takeBackMark(db, actor, who);

  // An apply holds the rules while it writes enrolments. Held the other way round, the two would
  // wait for each other.
  it.each([
    ['a mark', mark, null],
    ['taking one back', takeBack, MARK.reason],
  ])('%s waits for the rules, and holds no enrolment meanwhile', async (_what, change, before) => {
    if (before !== null) {
      await mark();
    }
    const applying = (tx: TestDb) => lockRules(tx as never, actor.organisationId);
    const writing = async (tx: TestDb) => {
      const [row] = await tx
        .update(enrolments)
        .set({ byHand: false })
        .where(eq(enrolments.id, who.id))
        .returning();
      expect(row.completedReason).toBe(before);
    };
    expect(await whileChanging(real, applying, change, writing)).toMatchObject({ changed: true });
  });

  it('gives the next course when its rule is saved at the same moment', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await newRound();
      const both = [
        mark,
        () => createEnrolmentRule(db, actor, { courseId: next, target: after() }),
      ];
      await Promise.all((round % 2 ? both : both.reverse()).map((one) => one()));
      expect(await standing(db, next)).toEqual([who.userId]);
    }
  });

  it('leaves nobody with the next course when the mark or its rule goes at the same moment', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      await newRound();
      const ruleId = await seedRule(db, actor.organisationId, next, after());
      await mark();
      const undo = round % 3 === 0 ? mark : takeBack;
      await Promise.all([deleteEnrolmentRule(db, actor, { courseId: next, ruleId }), undo()]);
      expect(await standing(db, next)).toEqual([]);
    }
  });
});
