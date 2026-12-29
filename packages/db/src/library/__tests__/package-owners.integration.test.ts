import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, it, expect } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { migrationsUpTo, removeMigrationFolders } from '../../__tests__/migrations-up-to.js';
import {
  MIGRATIONS_FOLDER,
  openTestDb,
  seedOrganisation,
  SQLSTATE,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { libraryItems, scormPackages } from '../../schema.js';

let test: OpenTestDb;
beforeAll(async () => {
  test = await openTestDb();
});
afterAll(() => test.close());
afterAll(removeMigrationFolders);

const scormHolder = (
  org: string,
  item: string,
  kind: 'scorm' | 'cmi5',
  version: number,
  course: string | null = null,
) =>
  test.db.execute(sql`
    insert into scorm_packages
      (id, organisation_id, course_id, library_item_id, library_kind, version,
       scorm_version, title, launch_href, settings, file_count, total_bytes, storage_prefix)
    values
      (${randomUUID()}, ${org}, ${course}, ${item}, ${kind}, ${version},
       '1.2', 'Safety', 'index.html', '{}', 1, 10, 'scorm/fixture/')
  `);

it('requires exactly one owner, in the same organization and of the correct kind', async () => {
  const org = await seedOrganisation(test.db);
  const other = await seedOrganisation(test.db);
  const course = await seedCourse(test.db, org);
  const [scorm, cmi5] = await test.db
    .insert(libraryItems)
    .values([
      { organisationId: org, kind: 'scorm', title: 'Safety', completionRule: 'content_reports' },
      { organisationId: org, kind: 'cmi5', title: 'Safety', completionRule: 'content_reports' },
    ])
    .returning();
  await expect(scormHolder(org, scorm.id, 'scorm', 1)).resolves.toBeDefined();
  expect(await sqlStateOf(scormHolder(org, scorm.id, 'scorm', 2, course))).toBe(SQLSTATE.check);
  expect(await sqlStateOf(scormHolder(other, scorm.id, 'scorm', 3))).toBe(SQLSTATE.foreignKey);
  expect(await sqlStateOf(scormHolder(org, cmi5.id, 'scorm', 4))).toBe(SQLSTATE.foreignKey);
  expect(await sqlStateOf(scormHolder(org, cmi5.id, 'cmi5', 5))).toBe(SQLSTATE.check);
});

it('retains course-owned packages through upgrade', async () => {
  const { db, close } = await openTestDb(migrationsUpTo('0091_brand_icons'));
  try {
    const org = await seedOrganisation(db);
    const course = randomUUID();
    // Seed only the course columns available in 0091.
    await db.execute(sql`
      insert into courses (id, organisation_id, title, published, kind, content_url, completion_rule)
      values (${course}, ${org}, 'Safety', true, 'link', 'https://example.test/safety', 'on_confirm')
    `);
    const packageId = randomUUID();
    await db.execute(sql`
      insert into scorm_packages
        (id, organisation_id, course_id, version, scorm_version,
         title, launch_href, settings, file_count, total_bytes, storage_prefix)
      values (${packageId}, ${org}, ${course}, 1, '1.2', 'Safety',
        'index.html', '{}', 1, 10, 'scorm/legacy/')
    `);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    expect(
      await db.select().from(scormPackages).where(eq(scormPackages.id, packageId)),
    ).toMatchObject([{ courseId: course, libraryItemId: null, storagePrefix: 'scorm/legacy/' }]);
  } finally {
    await close();
  }
});
