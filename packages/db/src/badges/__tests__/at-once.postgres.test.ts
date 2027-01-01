import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedBadge } from '../../__tests__/badge-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { completeCourse, seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { whileChanging } from '../../__tests__/while-changing.js';
import { listMyBadges } from '../mine.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('the last two courses of a path at once', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'badges');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  it('give its badge, though neither sees the other when it starts', async () => {
    const organisationId = await seedOrganisation(db);
    const userId = await seedPerson(db, organisationId);
    const one = await seedCourse(db, organisationId);
    const two = await seedCourse(db, organisationId);
    const pathId = await seedPath(db, organisationId, [one, two]);
    await seedBadge(db, organisationId, { pathId });
    await seedAssignment(db, organisationId, pathId, { kind: 'person', userId });
    await whileChanging(
      pg,
      (other) => completeCourse(other, userId, one),
      () => completeCourse(db, userId, two),
    );
    expect(await listMyBadges(db, { organisationId, userId })).toHaveLength(1);
  });
});
