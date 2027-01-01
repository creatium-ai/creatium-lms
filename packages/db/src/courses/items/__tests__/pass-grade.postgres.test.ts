import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt } from '../../../__tests__/course-item-seeds.js';
import { judgeByAverage, seedGraded } from '../../../__tests__/pass-grade-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 15;

describe.skipIf(!url)('a pass grade at the same moment', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    judgeByAverage();
    pg = await openRealPostgres(url ?? '', 'pass_grade');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(async () => {
    await pg.close();
  });

  it('the last two scores at once complete the course', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { who, score } = await seedGraded(db, org, 70);
      expect(await Promise.all([score(0, 8), score(1, 7)])).toEqual(['recorded', 'recorded']);
      expect(await finishedAt(db, who.id)).toBeInstanceOf(Date);
    }
  });

  it('the last score and an easier rule at once complete it, whoever comes first', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { who, score, rules } = await seedGraded(db, org, 90);
      await score(0, 7);
      const [sent, saved] = await Promise.all([score(1, 7), rules({ passPercent: 60 })]);
      expect(sent).toBe('recorded');
      expect(saved).toMatchObject({ passPercent: 60 });
      expect(await finishedAt(db, who.id)).toBeInstanceOf(Date);
    }
  });
});
