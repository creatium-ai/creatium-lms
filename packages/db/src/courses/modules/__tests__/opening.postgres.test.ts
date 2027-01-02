import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { findCourseModules, launchItem, saveCourseModules } from '../../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('giving a lesson a day at the same moment as', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'opening_dates');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(() => pg.close());

  /** Saves the course with its first lesson closed for so many days. */
  const close = (who: InModules, opensAfterDays: number) =>
    saveCourseModules(db, unnamed(org), {
      courseId: who.courseId,
      revision: 0,
      wasPublished: true,
      modules: [
        {
          id: who.module.id,
          title: 'First',
          items: who.items.map((id, at) => ({
            ...{ id, title: `Part ${at}`, description: null },
            ...(at === 0 && { opensAt: null, opensAfterDays }),
          })),
        },
      ],
    });
  const launch = async (who: InModules) =>
    (await launchItem(db, { ...who, itemId: who.items[0] })).status;

  it('another author who gives it another one: only the first is saved', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedInModules(db, org, [{}, {}]);
      const saved = await Promise.all([close(who, 3), close(who, 9)]);
      expect(saved.map(({ status }) => status).sort()).toEqual(['modules_changed', 'saved']);
      const kept = saved[0].status === 'saved' ? 3 : 9;
      const found = await findCourseModules(db, org, who.courseId);
      expect(found?.modules[0].items[0].opensAfterDays).toBe(kept);
    }
  });

  it('another author who has it wait the other way round: no circle is ever saved', async () => {
    const wait = (who: InModules, at: number) =>
      saveCourseModules(db, unnamed(org), {
        courseId: who.courseId,
        revision: 0,
        wasPublished: true,
        modules: [
          {
            ...{ id: who.module.id, title: 'First' },
            items: who.items.map((id, place) => ({
              ...{ id, title: `Part ${place}`, description: null },
              ...(place === at && {
                opensAt: null,
                opensWhen: { match: 'all', conditions: [{ lesson: who.items[1 - at] }] },
              }),
            })),
          },
        ],
      });
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedInModules(db, org, [{}, {}]);
      const saved = await Promise.all([wait(who, 0), wait(who, 1)]);
      expect(saved.map(({ status }) => status).sort()).toEqual(['modules_changed', 'saved']);
      const found = await findCourseModules(db, org, who.courseId);
      const waiting = found?.modules[0].items.filter(({ opensWhen }) => opensWhen);
      expect(waiting).toHaveLength(1);
    }
  });

  it('a learner who opens it: that goes first or is refused, and then it is closed', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedInModules(db, org, [{}, {}]);
      const [saved, opened] = await Promise.all([close(who, 3), launch(who)]);
      expect(saved.status).toBe('saved');
      expect(['launched', 'opens_after']).toContain(opened);
      expect(await launch(who)).toBe('opens_after');
    }
  });
});
