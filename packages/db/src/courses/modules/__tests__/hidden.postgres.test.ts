import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt, seedInModules, type InModules } from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { confirmCompletion, findMyOutline, launchItem, saveCourseModules } from '../../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('hiding a lesson at the same moment as', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'hidden_lessons');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(() => pg.close());

  /** Saves the course with this one of its lessons hidden. */
  const hide = (who: InModules, hidden: number) =>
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
            hidden: at === hidden,
          })),
        },
      ],
    });

  it('another author who hides another one: only the first is saved', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedInModules(db, org, [{}, {}]);
      const saved = await Promise.all([hide(who, 0), hide(who, 1)]);
      expect(saved.map(({ status }) => status).sort()).toEqual(['modules_changed', 'saved']);
      expect(await findMyOutline(db, who)).toMatchObject({ outline: { itemCounts: { total: 1 } } });
    }
  });

  it('a learner who finishes the other one: the course is finished', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const who = await seedInModules(db, org, [{}, {}]);
      const launched = await launchItem(db, { ...who, itemId: who.items[0] });
      const attemptId = 'attempt' in launched ? launched.attempt.id : '';
      const [saved, done] = await Promise.all([
        hide(who, 1),
        confirmCompletion(db, { ...who, attemptId }),
      ]);
      expect([saved.status, done.status]).toEqual(['saved', 'ok']);
      expect(await finishedAt(db, who.id)).toBeInstanceOf(Date);
    }
  });
});
