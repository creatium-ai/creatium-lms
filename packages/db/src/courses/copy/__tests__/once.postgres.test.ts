import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule, storedModules } from '../../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { whileChanging } from '../../../__tests__/while-changing.js';
import { auditEvents, courses } from '../../../schema.js';
import { copyCourse } from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
const KEY = '7b0c2f9a-1111-4222-8333-944455556666';

describe.runIf(url)('a copy asked for again while the first try still runs', () => {
  let real: RealPostgres;
  let db: TestDb;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'copy_once');
    db = real.db as unknown as TestDb;
  });
  afterAll(async () => {
    await real.close();
  });

  it('waits for the first, and answers with its copy', async () => {
    const org = await seedOrganisation(db);
    const changes = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
    const courseId = await seedCourse(db, org, changes);
    const module = await seedModule(db, { organisationId: org, courseId });
    await seedItem(db, module, 0, { title: 'Find the exits' });
    const copy = (on: TestDb) => copyCourse(on, unnamed(org), courseId, KEY);

    let first: Awaited<ReturnType<typeof copy>>;
    const second = await whileChanging(
      real,
      async (other) => {
        first = await copy(other);
      },
      () => copy(db),
    );

    expect(second).toEqual({ ...(first as object), isNew: false });
    expect(await db.$count(courses, eq(courses.organisationId, org))).toBe(2);
    expect(await db.$count(auditEvents, eq(auditEvents.organisationId, org))).toBe(1);
    const { id } = (second as { course: { id: string } }).course;
    expect(await storedModules.modulesOf(db, id)).toHaveLength(1);
  });
});
