import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule, type SeededModule } from '../../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { addCourseParts } from '../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two authors at the same moment', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'course_parts');
    db = pg.db as unknown as TestDb;
    org = await seedOrganisation(db);
  });
  afterAll(async () => {
    await pg.close();
  });

  const divided = async () => {
    const given = { kind: null, contentUrl: null, completionRule: null, published: false };
    const courseId = await seedCourse(db, org, { ...given, hasModules: true });
    const module = await seedModule(db, { organisationId: org, courseId });
    await seedItem(db, module);
    return module;
  };
  const take = (from: SeededModule, into: SeededModule) =>
    addCourseParts(db, unnamed(org), {
      courseId: into.courseId,
      moduleId: into.id,
      revision: 0,
      wasPublished: false,
      fromCourseId: from.courseId,
      fromRevision: 0,
      moduleIds: [from.id],
      itemIds: [],
    });

  it('can take parts of each other, one after the other', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const [one, other] = [await divided(), await divided()];
      const results = await Promise.all([take(one, other), take(other, one)]);
      // Neither waits for ever: the second sees that its source is not what it was.
      expect(results.map(({ status }) => status).sort()).toEqual(['added', 'source_changed']);
    }
  });
});
