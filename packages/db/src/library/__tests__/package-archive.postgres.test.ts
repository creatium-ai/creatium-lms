import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchCmi5 } from '../../__tests__/cmi5-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedModule } from '../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { findCmi5File } from '../../courses/cmi5/session.js';
import { publishModules } from '../../courses/modules/publish.js';
import { packageLeftoversOf } from '../../courses/package-leftovers.js';
import { cmi5Packages, enrolments, libraryItems } from '../../schema.js';
import { attachLibraryPackage } from '../attach-package.js';
import { setLibraryItemArchived } from '../change.js';
import { storeLibraryPackage } from '../store-package.js';

const url = process.env.TEST_POSTGRES_URL;
let pg: RealPostgres;
const seedDb = () => pg.db as unknown as TestDb;
beforeAll(async () => {
  if (url) {
    pg = await openRealPostgres(url, 'library_archive');
  }
});
afterAll(() => pg?.close());

it.runIf(process.env.CI)('has PostgreSQL available in CI', () => expect(url).toBeTruthy());

async function fixture() {
  const organisationId = await seedOrganisation(seedDb());
  const actor = { organisationId, id: null, requestId: null };
  const courseId = await seedCourse(seedDb(), organisationId, {
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });
  const { id: moduleId } = await seedModule(seedDb(), { organisationId, courseId });
  const prefix = `cmi5/${organisationId}/${randomUUID()}/${randomUUID()}/`;
  const item = await storeLibraryPackage(pg.db, actor, {
    kind: 'cmi5',
    title: 'Safety',
    storagePrefix: prefix,
    files: [{ path: 'index.html', pathKey: 'index.html', size: 10, contentType: 'text/html' }],
    entries: [{ title: 'Safety', structure: {}, warnings: [] }],
  });
  const request = { libraryItemId: item.id, courseId, moduleId, revision: 0, wasPublished: false };
  return { actor, item, request, prefix };
}

it.skipIf(!url)('refuses an attachment waiting behind archive', async () => {
  const { actor, item, request } = await fixture();
  const answer = await whileChanging(
    pg,
    (other) => setLibraryItemArchived(partOf(other), actor, item.id, true),
    () => attachLibraryPackage(pg.db, actor, request),
  );
  expect(answer).toEqual({ status: 'no_package' });
  expect(await pg.db.$count(cmi5Packages, eq(cmi5Packages.courseId, request.courseId))).toBe(0);
});

it.skipIf(!url)('keeps shared bytes when a waiting archive follows an attachment', async () => {
  const { actor, item, request, prefix } = await fixture();
  await whileChanging(
    pg,
    (other) => attachLibraryPackage(partOf(other), actor, request),
    () => setLibraryItemArchived(pg.db, actor, item.id, true),
    async (other) =>
      expect(await packageLeftoversOf(other)).not.toContainEqual(
        expect.objectContaining({ storagePrefix: prefix }),
      ),
  );
  // A storage-level deletion of the holder must leave the course row and its files alive.
  await pg.db.delete(libraryItems).where(eq(libraryItems.id, item.id));
  expect(await pg.db.$count(cmi5Packages, eq(cmi5Packages.courseId, request.courseId))).toBe(1);
  expect(await packageLeftoversOf(pg.db)).not.toContainEqual(
    expect.objectContaining({ storagePrefix: prefix }),
  );
  const { courseId } = request;
  expect(await publishModules(pg.db, actor, courseId)).toMatchObject({ status: 'updated' });
  const organisationId = actor.organisationId;
  const userId = await seedPerson(seedDb(), organisationId, { status: 'active' });
  const [person] = await pg.db
    .insert(enrolments)
    .values({ organisationId, courseId, userId })
    .returning();
  const [lesson] = await pg.db
    .select({ id: cmi5Packages.itemId })
    .from(cmi5Packages)
    .where(eq(cmi5Packages.courseId, courseId));
  const launched = await launchCmi5(pg.db, person, { itemId: lesson.id });
  expect(await findCmi5File(pg.db, launched, 'index.html')).toEqual({
    userId,
    storageKey: `${prefix}index.html`,
    size: 10,
    contentType: 'text/html',
  });
  await pg.db.delete(cmi5Packages).where(eq(cmi5Packages.courseId, request.courseId));
  expect(await packageLeftoversOf(pg.db)).toContainEqual(
    expect.objectContaining({ storagePrefix: prefix }),
  );
});
