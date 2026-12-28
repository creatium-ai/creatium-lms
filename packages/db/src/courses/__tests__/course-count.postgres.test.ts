import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { countCourses } from '../course-list.js';

// A statement is only stopped by a real Postgres. This needs TEST_POSTGRES_URL, one whose user
// may create a database.
const url = process.env.TEST_POSTGRES_URL;

// Without this, dropping the variable from CI would skip every test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a count of courses that takes too long', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'course_count');
    org = await seedOrganisation(real.db as unknown as TestDb);
    await seedCourse(real.db as unknown as TestDb, org);
  }, 60_000);
  afterAll(() => real.close());

  it('is left out, and the next one is made as before', async () => {
    const filter = { organisationId: org, limit: 10 };
    const holder = await real.pool.connect();
    try {
      await holder.query('begin');
      await holder.query('lock table courses in access exclusive mode');
      expect(await countCourses(real.db, filter, { timeoutMs: 50 })).toBeUndefined();
    } finally {
      await holder.query('rollback');
      holder.release();
    }
    expect(await countCourses(real.db, filter)).toBe(1);
  });
});
