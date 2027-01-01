import { setTimeout as sleep } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../__tests__/course-item-seeds.js';
import { seedEnrolment, stored } from '../../__tests__/course-seeds.js';
import { seedLtiLearner, startedLaunch } from '../../__tests__/lti-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import {
  awardsOf,
  expiresIn,
  giveCertificates,
  renew,
  renewalsOf,
  roundOf,
} from '../../__tests__/renewal-seeds.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { recordLtiScore, type ScoreRecord } from '../../lti/scores.js';
import { enrolments, ltiResults } from '../../schema.js';
import { launchItem } from '../items/launch.js';
import { markLesson } from '../items/lesson-mark.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 15;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a renewal and something of the same moment', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'course_renewal');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(async () => {
    await pg.close();
  });

  async function untilWaiting(count: number) {
    for (let tries = 0; tries < 200; tries += 1) {
      const { rows } = await pg.pool.query<{ waiting: number }>(
        `select count(*)::int as waiting from pg_stat_activity
         where datname = current_database() and wait_event_type = 'Lock'`,
      );
      if (rows[0].waiting >= count) {
        return;
      }
      await sleep(25);
    }
    throw new Error(`fewer than ${count} waited`);
  }

  async function open(who: InModules, itemId: string) {
    const launched = await launchItem(db, { ...who, itemId });
    return 'attempt' in launched ? launched.attempt.id : launched.status;
  }

  const finish = (who: InModules, attemptId: string) =>
    confirmCompletion(db, { ...who, attemptId });

  async function certified() {
    const who = await seedInModules(db, org, [{}, {}]);
    await giveCertificates(db, who);
    for (const itemId of who.items) {
      await finish(who, await open(who, itemId));
    }
    await expiresIn(db, who, 5);
    return who;
  }

  it('begins once when two are asked for at once', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await certified();
      const answers = await Promise.all([renew(db, who), renew(db, who)]);
      expect(answers.map(({ status }) => status).sort()).toEqual(['running', 'started']);
      expect(await renewalsOf(db, who)).toHaveLength(1);
      expect(await stored.attemptsOf(db, who.id)).toHaveLength(3);
    }
  });

  it('begins once when both wait for the same row', async () => {
    const who = await certified();
    let answers: Promise<{ status: string }[]> = Promise.resolve([]);
    await db.transaction(async (tx) => {
      await tx.select().from(enrolments).where(eq(enrolments.id, who.id)).for('no key update');
      answers = Promise.all([renew(db, who), renew(db, who)]);
      await untilWaiting(2);
    });
    expect((await answers).map(({ status }) => status).sort()).toEqual(['running', 'started']);
  });

  it('gives one certificate when the last lesson is finished twice at once', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await certified();
      await renew(db, who);
      const [one, two] = [await open(who, who.items[0]), await open(who, who.items[1])];
      await Promise.all([finish(who, one), finish(who, two), finish(who, two)]);
      expect(await awardsOf(db, who)).toHaveLength(2);
      expect((await renewalsOf(db, who))[0].finishedAt).toBeInstanceOf(Date);
    }
  });

  it('never carries a lesson that is finished at that moment into the new round', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await certified();
      const added = await seedInModules(db, org, [{}]);
      const attempts = await stored.attemptsOf(db, who.id);
      const lesson = attempts.find(({ itemId }) => itemId === who.items[1]);
      const [renewed, finished] = await Promise.all([
        renew(db, who),
        finish(who, lesson?.id ?? ''),
        open(added, added.items[0]),
      ]);
      expect(renewed.status).toBe('started');
      expect(['ok', 'superseded']).toContain(finished.status);
      expect(await roundOf(db, who)).toEqual([]);
      expect(await stored.attempt(db, lesson?.id ?? '')).toMatchObject({
        itemId: null,
        pastItemId: who.items[1],
        completedAt: lesson?.completedAt,
      });
    }
  });

  it('tells an old lesson that waited for the renewal that the course was begun again', async () => {
    const who = await certified();
    const [lesson] = (await stored.attemptsOf(db, who.id)).filter(({ itemId }) => itemId !== null);
    let finished: Promise<{ status: string }> | undefined;
    await db.transaction(async (tx) => {
      expect(await renew(tx as unknown as TestDb, who)).toMatchObject({ status: 'started' });
      finished = finish(who, lesson.id);
      await untilWaiting(1);
    });
    expect(await finished).toEqual({ status: 'superseded' });
  });

  it('lets a lesson that opens at that moment be of one round or the other, whole', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await certified();
      const [renewed] = await Promise.all([renew(db, who), open(who, who.items[0])]);
      expect(renewed.status).toBe('started');
      const now = await roundOf(db, who);
      expect([0, 2]).toContain(now.length);
      expect(now.every(({ completedAt }) => completedAt === null)).toBe(true);
      expect((await stored.attemptsOf(db, who.id)).length).toBe(3 + now.length);
    }
  });

  it('puts a lesson marked at that moment in one round or the other, whole', async () => {
    const who = await certified();
    const { rows } = await pg.pool.query<{ id: string }>(
      'select id from users where organisation_id = $1 limit 1',
      [org],
    );
    const actor = { id: rows[0].id, organisationId: org, requestId: 'req-mark' };
    const lesson = { courseId: who.courseId, userId: who.userId, itemId: who.items[0] };
    let marked: Promise<{ status: string }> | undefined;
    await db.transaction(async (tx) => {
      expect(await renew(tx as unknown as TestDb, who)).toMatchObject({ status: 'started' });
      marked = markLesson(db, actor, { ...lesson, reason: 'On site' });
      await untilWaiting(1);
    });
    expect(await marked).toMatchObject({ status: 'marked', lessonCompleted: true });
    const now = await roundOf(db, who);
    expect(now).toMatchObject([{ itemId: null, progress: 0.5, completedAt: null }]);
  });

  it('waits for the first lesson of a course without any attempt yet', async () => {
    const who = await seedEnrolment(db, org);
    await giveCertificates(db, who);
    await db.update(enrolments).set({ completedAt: new Date() }).where(eq(enrolments.id, who.id));
    await expiresIn(db, who, 5);
    let renewed: Promise<{ status: string }> | undefined;
    await db.transaction(async (tx) => {
      expect(await launchCourse(tx as unknown as TestDb, who)).toMatchObject({
        status: 'launched',
      });
      renewed = renew(db, who);
      await untilWaiting(1);
    });
    expect(await renewed).toMatchObject({ status: 'started' });
    expect(await stored.attemptsOf(db, who.id)).toHaveLength(1);
  });

  /** A course that is one outside tool, finished by its score. */
  async function scoredByTool() {
    const learner = await seedLtiLearner(db, org);
    const who = { ...learner, id: learner.enrolmentId };
    await giveCertificates(db, who);
    const { lineItemId, subject } = await startedLaunch(db, learner);
    const send = (scoreGiven: number) => {
      const score: ScoreRecord = {
        ...{ lineItemId, subject, scoreGiven, scoreMaximum: 10, comment: null, completed: true },
        ...{ timestamp: new Date().toISOString(), activityProgress: 'Completed' },
        gradingProgress: 'FullyGraded',
      };
      return recordLtiScore(db, { toolId: learner.toolId, organisationId: org }, score);
    };
    expect(await send(7)).toBe('recorded');
    await expiresIn(db, who, 5);
    return { who, send };
  }

  it('ignores the score of a tool that waited while the renewal began', async () => {
    const { who, send } = await scoredByTool();
    let sent: Promise<string> | undefined;
    await db.transaction(async (tx) => {
      expect(await renew(tx as unknown as TestDb, who)).toMatchObject({ status: 'started' });
      sent = send(2);
      await untilWaiting(1);
    });
    expect(await sent).toBe('stale');
    const kept = await db.select().from(ltiResults).where(eq(ltiResults.userId, who.userId));
    expect(kept.map(({ scoreGiven }) => scoreGiven)).toEqual([7]);
  });
});
