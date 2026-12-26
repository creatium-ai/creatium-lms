import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { whileChanging } from '../../../__tests__/while-changing.js';
import * as schema from '../../../schema.js';
import { madeBefore } from '../../made-once.js';
import { expectFiles } from '../new-files.js';
import { courseAfterFailure } from '../once.js';
import { addCourseFromFile } from '../write.js';
import { bareCourse, wholeCourse } from './new-course.js';

const { auditEvents, courses } = schema;
const url = process.env.TEST_POSTGRES_URL;

/** So that what is made is saved only when the change around it is, not by itself. */
const partOf = (other: TestDb) =>
  ({ transaction: (work: (tx: TestDb) => unknown) => work(other) }) as unknown as TestDb;

/** The same database, where something else happens between the first question and the second. */
function betweenReads({ pool }: RealPostgres, happens: () => Promise<unknown>): TestDb {
  let asked = 0;
  const query = async (...question: Parameters<typeof pool.query>) => {
    asked += 1;
    if (asked === 2) {
      await happens();
    }
    return pool.query(...question);
  };
  return drizzle({ client: { query } as unknown as pg.Pool, schema }) as unknown as TestDb;
}

describe.runIf(url)('a course from a file whose making is still being saved', () => {
  let real: RealPostgres;
  let db: TestDb;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'from_file_once');
    db = real.db as unknown as TestDb;
  });
  beforeEach(async () => {
    org = await seedOrganisation(db);
  });
  afterAll(async () => {
    await real.close();
  });

  it('is waited for before anyone says that it was not made', async () => {
    const files = `scorm/${org}/${randomUUID()}/${randomUUID()}/`;
    await expectFiles(db, org, [files]);
    const made = wholeCourse(files);
    const found = await whileChanging(
      real,
      (other) => addCourseFromFile(partOf(other), unnamed(org), made),
      () => courseAfterFailure(db, org, { id: made.id, storagePrefixes: [files] }),
    );
    expect(found).toMatchObject({ status: 'made', course: { id: made.id } });
  });

  it('leaves the files of another try to be removed', async () => {
    const [first, second] = [bareCourse(), `scorm/${org}/${randomUUID()}/${randomUUID()}/`];
    await expectFiles(db, org, [second]);
    const about = { id: first.id, storagePrefixes: [second] };
    expect(await courseAfterFailure(db, org, about)).toBeUndefined();
    await addCourseFromFile(db, unnamed(org), first);
    expect(await courseAfterFailure(db, org, about)).toMatchObject({ status: 'made_before' });
    expect(await courseAfterFailure(db, await seedOrganisation(db), about)).toBeUndefined();
  });

  it('is not taken for a deleted one when it is saved while it is looked for', async () => {
    const made = bareCourse();
    const saved = vi.fn(() => addCourseFromFile(db, unnamed(org), made));
    expect(await madeBefore(betweenReads(real, saved), org, made.id)).toMatchObject({
      id: made.id,
    });
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('is the one that a second try with its id answers with', async () => {
    const made = bareCourse();
    const again = await whileChanging(
      real,
      (other) => addCourseFromFile(partOf(other), unnamed(org), made),
      () => addCourseFromFile(db, unnamed(org), made),
    );
    expect(again).toMatchObject({ status: 'made_before', course: { id: made.id } });
    expect(await db.$count(courses, eq(courses.organisationId, org))).toBe(1);
    expect(await db.$count(auditEvents, eq(auditEvents.organisationId, org))).toBe(1);
  });
});
