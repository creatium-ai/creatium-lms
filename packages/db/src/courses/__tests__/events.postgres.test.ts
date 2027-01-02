import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { seedEnrolment, VIDEO_CONTENT } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { launchAt } from '../../__tests__/scorm-seeds.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { attempts, learningEvents } from '../../schema.js';
import { type LaunchRequest, type LaunchResult } from '../launch.js';
import { confirmCompletion, reportProgress } from '../progress.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const AT_ONCE = 4;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('what learning says of the same moment', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'learning_events');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });

  afterAll(async () => {
    await pg.close();
  });

  const launch = async (
    { organisationId, userId, courseId }: LaunchRequest,
    itemId: string | null,
  ) => {
    const request = { organisationId, userId, courseId, itemId };
    const result: LaunchResult = await launchAt(db, request, async () => undefined);
    if (result.status !== 'launched') {
      throw new Error(`the launch was refused: ${result.status}`);
    }
    return result.attempt;
  };

  const typesOf = (given: { events?: { type: string }[] }[]) =>
    given.flatMap(({ events = [] }) => events.map(({ type }) => type)).sort();

  it('a course launched several times at once starts and completes once', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedEnrolment(db, org, { completionRule: 'on_open' });
      const all = await Promise.all(Array.from({ length: AT_ONCE }, () => launch(who, null)));
      expect(typesOf(all)).toEqual(['attempt_started', 'course_completed']);
    }
  });

  it('so does a lesson', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedInModules(db, org, [{ completionRule: 'on_open' }]);
      const [item] = who.items;
      const all = await Promise.all(Array.from({ length: AT_ONCE }, () => launch(who, item)));
      expect(typesOf(all)).toEqual(['attempt_started', 'course_completed', 'lesson_completed']);
    }
  });

  /** As if they were last here two days ago. */
  const wasAway = (enrolmentId: string) =>
    db
      .update(attempts)
      .set({ lastActivityAt: sql`now() - interval '2 days'` })
      .where(eq(attempts.enrolmentId, enrolmentId));
  const timesBack = (userId: string) =>
    db.$count(
      learningEvents,
      and(eq(learningEvents.userId, userId), eq(learningEvents.kind, 'continued')),
    );

  it('a course open in several tabs is come back to once', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedEnrolment(db, org, VIDEO_CONTENT);
      const launched = await launchAt(db, { ...who, itemId: null }, async () => undefined);
      if (launched.status !== 'launched') {
        throw new Error(`the launch was refused: ${launched.status}`);
      }
      const { attempt, launchId } = launched;
      const report = { ...who, attemptId: attempt.id, launchId };
      await wasAway(who.id);
      await Promise.all(
        Array.from({ length: AT_ONCE }, () =>
          reportProgress(db, { ...report, watchedSeconds: 30, positionSeconds: 30 }),
        ),
      );
      expect(await timesBack(who.userId)).toBe(1);
      await wasAway(who.id);
      await Promise.all(Array.from({ length: AT_ONCE }, () => launch(who, null)));
      expect(await timesBack(who.userId)).toBe(2);
    }
  });

  it('two last lessons finished at once complete the course once', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedInModules(db, org, [{}, {}]);
      const open = [await launch(who, who.items[0]), await launch(who, who.items[1])];
      const sent = [...open, ...open].map(({ id }) =>
        confirmCompletion(db, { ...who, attemptId: id }),
      );
      const done = (await Promise.all(sent)).map((result) =>
        result.status === 'ok' ? result.attempt : {},
      );
      expect(typesOf(done)).toEqual(['course_completed', 'lesson_completed', 'lesson_completed']);
    }
  });
});
