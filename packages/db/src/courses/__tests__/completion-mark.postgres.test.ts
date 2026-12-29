import { setTimeout as sleep } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchCmi5, seedCmi5Package } from '../../__tests__/cmi5-seeds.js';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { seedEnrolment, stored, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import { seedLtiLearner, startedLaunch } from '../../__tests__/lti-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { commitCounting, launchScorm, seedScormPackage } from '../../__tests__/scorm-seeds.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { recordLtiScore } from '../../lti/scores.js';
import { enrolments } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { setPublished } from '../authoring.js';
import { changeCmi5Session } from '../cmi5/session.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { launchItem } from '../items/launch.js';
import { launchCourse } from '../launch.js';
import { confirmCompletion } from '../progress.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const MARK = { day: '2026-12-01', reason: 'Attended the class on site' };

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a mark and a completion of the same moment', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'completion_mark');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });

  afterAll(async () => {
    await pg.close();
  });

  const by = () => ({ organisationId: org, id: null, requestId: null });
  const mark = (who: SeededEnrolment) => markComplete(db, by(), { ...who, ...MARK });
  const takeBack = (who: SeededEnrolment) => takeBackMark(db, by(), who);

  /** Waits until this many connections of this database wait for a lock another one holds. */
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

  const holdRow = (tx: Database, { id }: SeededEnrolment) =>
    tx.select().from(enrolments).where(eq(enrolments.id, id)).for('no key update');

  /** The date of the enrolment is that of the person's own attempt, with no mark left. */
  async function expectOwnDate(who: SeededEnrolment) {
    const own = (await stored.attemptsOf(db, who.id)).find(({ itemId }) => itemId === null);
    expect(own?.completedAt).toBeInstanceOf(Date);
    expect(await stored.enrolment(db, who.id)).toMatchObject({
      completedAt: own?.completedAt,
      completedReason: null,
    });
  }

  type Finish = () => Promise<unknown>;

  async function packageCourse(seed: typeof seedCmi5Package | typeof seedScormPackage) {
    const who = await seedEnrolment(db, org, {
      kind: null,
      contentUrl: null,
      completionRule: null,
      published: false,
    });
    await seed(db, org, who.courseId);
    await setPublished(db, by(), who.courseId, true);
    return who;
  }

  const WAYS: Record<string, () => Promise<{ who: SeededEnrolment; finish: Finish }>> = {
    'the learner confirms': async () => {
      const who = await seedEnrolment(db, org);
      const launched = await launchCourse(db, who);
      const attemptId = 'attempt' in launched ? launched.attempt.id : '';
      return { who, finish: () => confirmCompletion(db, { ...who, attemptId }) };
    },
    'the learner finishes the last lesson': async () => {
      const who = await seedInModules(db, org, [{}]);
      const launched = await launchItem(db, { ...who, itemId: who.items[0] });
      const attemptId = 'attempt' in launched ? launched.attempt.id : '';
      return { who, finish: () => confirmCompletion(db, { ...who, attemptId }) };
    },
    'the learner opens it the first time': async () => {
      const who = await seedEnrolment(db, org, { completionRule: 'on_open' });
      return { who, finish: () => launchCourse(db, who) };
    },
    'an outside tool sends a score': async () => {
      const { enrolmentId, ...learner } = await seedLtiLearner(db, org);
      const { lineItemId, subject } = await startedLaunch(db, { enrolmentId, ...learner });
      const scope = { toolId: learner.toolId, organisationId: org };
      const score = {
        lineItemId,
        subject,
        scoreGiven: 1,
        scoreMaximum: 1,
        comment: null,
        timestamp: new Date().toISOString(),
        activityProgress: 'Completed',
        gradingProgress: 'FullyGraded',
        completed: true,
      };
      const who = { ...learner, id: enrolmentId };
      return { who, finish: () => recordLtiScore(db, scope, score) };
    },
    'a SCORM package finishes': async () => {
      const who = await packageCourse(seedScormPackage);
      const { tokenHash } = await launchScorm(db, who);
      return { who, finish: () => commitCounting(db, tokenHash, {}, { completed: true }) };
    },
    'a cmi5 package finishes': async () => {
      const who = await packageCourse(seedCmi5Package);
      const { grantId } = await launchCmi5(db, who);
      const finish = () =>
        changeCmi5Session(db, grantId, async () => ({
          answer: 'saved',
          changes: { result: { completed: true, progress: null, totalTimeSeconds: 0 } },
        }));
      return { who, finish };
    },
  };

  describe.each(Object.entries(WAYS))('when %s', (_way, seed) => {
    it('while the mark is being taken back, the course ends completed', async () => {
      const { who, finish } = await seed();
      await mark(who);
      const both: Promise<unknown>[] = [];
      // The take-back waits at the enrolment with the attempt held, and the completion behind it.
      await db.transaction(async (tx) => {
        await holdRow(tx, who);
        both.push(takeBack(who));
        await untilWaiting(1);
        both.push(finish());
        await untilWaiting(2);
      });
      await Promise.all(both);
      await expectOwnDate(who);
    });

    it('just before the mark is taken back, the course ends completed', async () => {
      const { who, finish } = await seed();
      await mark(who);
      const both: Promise<unknown>[] = [];
      await db.transaction(async (tx) => {
        await holdRow(tx, who);
        both.push(finish());
        await sleep(100);
        both.push(takeBack(who));
        await untilWaiting(1);
      });
      await Promise.all(both);
      await expectOwnDate(who);
    });

    it('at any moment, the course ends completed', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const { who, finish } = await seed();
        await mark(who);
        await Promise.all(round % 2 ? [finish(), takeBack(who)] : [takeBack(who), finish()]);
        await expectOwnDate(who);
      }
    });

    it('while it is being marked, one of the two stands and neither is lost', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const { who, finish } = await seed();
        const [marked] = await Promise.all([mark(who), finish()]);
        const { completedReason } = await stored.enrolment(db, who.id);
        expect(completedReason).toBe(marked.status === 'marked' ? MARK.reason : null);
        if (marked.status === 'marked') {
          await takeBack(who);
        }
        await expectOwnDate(who);
      }
    });
  });

  it('two marks at once leave the one that came last', async () => {
    const who = await seedEnrolment(db, org);
    const results = await Promise.all([mark(who), mark(who), mark(who)]);
    expect(results.filter((result) => 'changed' in result && result.changed)).toHaveLength(1);
  });
});
