import { and, eq, inArray, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt, hideItem, saveItems } from '../../__tests__/course-item-seeds.js';
import {
  scoreFor,
  seedToolLessons,
  startedLesson,
  type ToolLessons,
} from '../../__tests__/lti-lesson-seeds.js';
import { LINK_ITEM } from '../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedSkill, type TestDb } from '../../__tests__/test-db.js';
import { launchItem } from '../../courses/items/launch.js';
import { confirmCompletion } from '../../courses/progress.js';
import {
  assessmentSkills,
  attempts,
  courseItems,
  learnerSkillLevels,
  ltiResults,
  skills,
} from '../../schema.js';
import { recordLtiScore, type ScoreRecord } from '../scores.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;

describe.skipIf(!url)('a score of a lesson at the same moment', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'lti_lessons');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });

  afterAll(async () => {
    await pg.close();
  });

  const send = (learner: ToolLessons, record: ScoreRecord) =>
    recordLtiScore(db, { toolId: learner.toolId, organisationId: org }, record);

  const courseRow = async ({ id }: ToolLessons) =>
    (
      await db
        .select()
        .from(attempts)
        .where(and(eq(attempts.enrolmentId, id), isNull(attempts.itemId)))
    )[0];

  it('and one of the other lesson with the same tool finish the course', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const learner = await seedToolLessons(db, org);
      const one = await startedLesson(db, learner, learner.items[0]);
      const other = await startedLesson(db, learner, learner.items[1]);
      const results = await Promise.all([
        send(learner, scoreFor(one, { scoreGiven: 1 })),
        send(learner, scoreFor(other, { scoreGiven: 2 })),
      ]);
      expect(results).toEqual(['recorded', 'recorded']);
      expect(await finishedAt(db, learner.id)).toBeInstanceOf(Date);
      const kept = await db.select().from(ltiResults).where(eq(ltiResults.userId, learner.userId));
      expect(new Map(kept.map((row) => [row.attemptId, row.scoreGiven]))).toEqual(
        new Map([
          [one.attemptId, 1],
          [other.attemptId, 2],
        ]),
      );
    }
  });

  it('and another lesson its learner finishes both count', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const learner = await seedToolLessons(db, org, [LINK_ITEM]);
      const [first, second, link] = learner.items;
      await hideItem(db, second);
      const started = await startedLesson(db, learner, first);
      const reading = await launchItem(db, { ...learner, itemId: link });
      const attemptId = reading.status === 'launched' ? reading.attempt.id : '';
      const [scored, confirmed] = await Promise.all([
        send(learner, scoreFor(started)),
        confirmCompletion(db, { ...learner, attemptId }),
      ]);
      expect([scored, confirmed.status]).toEqual(['recorded', 'ok']);
      expect(await courseRow(learner)).toMatchObject({ progress: 1 });
      expect(await finishedAt(db, learner.id)).toBeInstanceOf(Date);
    }
  });

  it('keeps the newest of many, sent in any order', async () => {
    const learner = await seedToolLessons(db, org);
    const started = await startedLesson(db, learner, learner.items[0]);
    const at = Date.now() - ROUNDS * 1000;
    const scores = Array.from({ length: ROUNDS }, (_, n) =>
      scoreFor(started, { scoreGiven: n, timestamp: new Date(at + n * 1000).toISOString() }),
    );
    await Promise.all(scores.reverse().map((record) => send(learner, record)));
    const [kept] = await db.select().from(ltiResults).where(eq(ltiResults.userId, learner.userId));
    expect(kept.scoreGiven).toBe(ROUNDS - 1);
  });

  it('and a save that takes the lesson out leave a course that adds up', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const learner = await seedToolLessons(db, org);
      const [first, second] = learner.items;
      const one = await startedLesson(db, learner, first);
      const other = await startedLesson(db, learner, second);
      await send(learner, scoreFor(one));
      const [scored] = await Promise.all([
        send(learner, scoreFor(other)),
        saveItems(db, learner, (tx) => hideItem(tx, second)),
      ]);
      expect(['recorded', 'no_line_item']).toContain(scored);
      const kept = await db
        .select()
        .from(ltiResults)
        .where(eq(ltiResults.attemptId, other.attemptId));
      expect(kept).toHaveLength(scored === 'recorded' ? 1 : 0);
      expect(await finishedAt(db, learner.id)).toBeInstanceOf(Date);
    }
  });

  it('waits for a save that is taking its lesson out, and is then refused', async () => {
    const learner = await seedToolLessons(db, org);
    const [first] = learner.items;
    const started = await startedLesson(db, learner, first);
    let sent: Promise<string> | undefined;
    await db.transaction(async (tx) => {
      await saveItems(tx, learner, (save) => hideItem(save, first));
      sent = send(learner, scoreFor(started));
      await pg.pool.query('select pg_sleep(0.3)');
    });
    expect(await sent).toBe('no_line_item');
    const [row] = await db.select().from(attempts).where(eq(attempts.id, started.attemptId));
    expect(row.completedAt).toBeNull();
  });

  it('waits for a skill that is being deleted, then keeps the score and the other level', async () => {
    const learner = await seedToolLessons(db, org);
    const [courseItemId] = learner.items;
    const going = await seedSkill(db, org);
    const staying = await seedSkill(db, org);
    await db
      .update(courseItems)
      .set({ activity: 'assessment' })
      .where(inArray(courseItems.id, learner.items));
    await db
      .insert(assessmentSkills)
      .values([going, staying].map((skillId) => ({ organisationId: org, courseItemId, skillId })));
    const started = await startedLesson(db, learner, courseItemId);
    let sent: Promise<string> | undefined;
    await db.transaction(async (tx) => {
      await tx.delete(skills).where(eq(skills.id, going));
      sent = send(learner, scoreFor(started));
      // Awaited after the commit: until then a refusal has nobody to tell.
      sent.catch(() => undefined);
      await expect
        .poll(
          async () => {
            const waiting = await pg.pool.query(
              "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
            );
            return waiting.rowCount;
          },
          { timeout: 20_000 },
        )
        .toBe(1);
    });
    expect(await sent).toBe('recorded');
    const kept = await db.select().from(ltiResults).where(eq(ltiResults.userId, learner.userId));
    expect(kept).toHaveLength(1);
    const levels = await db
      .select({ skillId: learnerSkillLevels.skillId })
      .from(learnerSkillLevels)
      .where(eq(learnerSkillLevels.userId, learner.userId));
    expect(levels).toEqual([{ skillId: staying }]);
  });
});
