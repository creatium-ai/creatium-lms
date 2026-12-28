import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { LINK_ITEM, seedModule } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { companyStorageBytes } from '../../company-storage.js';
import { deleteCourse } from '../../courses/delete.js';
import { publishModules } from '../../courses/modules/publish.js';
import {
  cmi5Packages,
  courseItems,
  MAX_MODULE_ITEMS,
  organisations,
  scormPackages,
} from '../../schema.js';
import type { Database } from '../../sign-in.js';
import { attachLibraryPackage } from '../attach-package.js';
import { setLibraryItemArchived } from '../change.js';
import { storeLibraryPackage } from '../store-package.js';

let test: OpenTestDb;
const db = () => test.db as unknown as Database;
beforeAll(async () => {
  test = await openTestDb();
});
afterAll(() => test.close());

const files = [{ path: 'index.html', pathKey: 'index.html', size: 10, contentType: 'text/html' }];
const moduleFor = async (organisationId: string) =>
  seedModule(test.db, {
    organisationId,
    courseId: await seedCourse(test.db, organisationId, {
      published: false,
      kind: null,
      contentUrl: null,
      completionRule: null,
    }),
  });

it('adds each launchable to each course, sharing bytes and keeping distinct package IDs', async () => {
  const organisationId = await seedOrganisation(test.db);
  const actor = { organisationId, id: null, requestId: null };
  const [one, two] = await Promise.all([moduleFor(organisationId), moduleFor(organisationId)]);
  const prefix = `scorm/${organisationId}/${randomUUID()}/${randomUUID()}/`;
  const item = await storeLibraryPackage(db(), actor, {
    kind: 'scorm',
    title: 'Safety',
    storagePrefix: prefix,
    files,
    entries: ['First', 'Second'].map((title) => ({
      title,
      scormVersion: '1.2',
      launchHref: 'index.html',
      settings: {},
      warnings: [],
    })),
  });
  for (const module of [one, two]) {
    const request = {
      libraryItemId: item.id,
      courseId: module.courseId,
      moduleId: module.id,
      revision: 0,
      wasPublished: false,
    };
    expect(await attachLibraryPackage(db(), actor, request)).toMatchObject({ status: 'attached' });
    expect(await attachLibraryPackage(db(), actor, request)).toMatchObject({ status: 'changed' });
  }
  const rows = await test.db
    .select()
    .from(scormPackages)
    .where(eq(scormPackages.storagePrefix, prefix));
  expect(rows.filter(({ libraryItemId }) => libraryItemId === item.id)).toHaveLength(2);
  expect(rows.filter(({ courseId }) => courseId === one.courseId)).toHaveLength(2);
  expect(rows.filter(({ courseId }) => courseId === two.courseId)).toHaveLength(2);
  expect(new Set(rows.map(({ id }) => id)).size).toBe(6);
  expect(await test.db.$count(courseItems, eq(courseItems.libraryItemId, item.id))).toBe(4);
  const [usage] = await test.db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, organisationId));
  expect(usage.bytes).toBe(10);
});

it('rolls back a cmi5 attach that only has room for one of its two lessons', async () => {
  const organisationId = await seedOrganisation(test.db);
  const actor = { organisationId, id: null, requestId: null };
  const { id: moduleId, courseId } = await moduleFor(organisationId);
  await test.db.insert(courseItems).values(
    Array.from({ length: MAX_MODULE_ITEMS - 1 }, (_, position) => ({
      ...LINK_ITEM,
      organisationId,
      courseId,
      moduleId,
      position,
    })),
  );
  const item = await storeLibraryPackage(db(), actor, {
    kind: 'cmi5',
    title: 'Safety',
    files,
    storagePrefix: `cmi5/${organisationId}/${randomUUID()}/${randomUUID()}/`,
    entries: ['First', 'Second'].map((title) => ({ title, structure: {}, warnings: [] })),
  });
  const request = { libraryItemId: item.id, courseId, moduleId, revision: 0, wasPublished: false };
  expect(await attachLibraryPackage(db(), actor, request)).toEqual({ status: 'module_full' });
  expect(await test.db.$count(courseItems, eq(courseItems.courseId, courseId))).toBe(
    MAX_MODULE_ITEMS - 1,
  );
  expect(await test.db.$count(cmi5Packages, eq(cmi5Packages.courseId, courseId))).toBe(0);
});

it('archives a package without changing what a course plays', async () => {
  const organisationId = await seedOrganisation(test.db);
  const actor = { organisationId, id: null, requestId: null };
  const { id: moduleId, courseId } = await moduleFor(organisationId);
  const item = await storeLibraryPackage(db(), actor, {
    kind: 'cmi5',
    title: 'Safety',
    files,
    storagePrefix: `cmi5/${organisationId}/${randomUUID()}/${randomUUID()}/`,
    entries: [{ title: 'First', structure: { id: 'https://example.test/course' }, warnings: [] }],
  });
  const request = { libraryItemId: item.id, courseId, moduleId, revision: 0, wasPublished: false };
  expect(await attachLibraryPackage(db(), actor, request)).toMatchObject({ status: 'attached' });
  const attached = await test.db
    .select()
    .from(cmi5Packages)
    .where(eq(cmi5Packages.courseId, courseId));
  expect(attached).toHaveLength(1);
  await setLibraryItemArchived(db(), actor, item.id, true);
  expect(await attachLibraryPackage(db(), actor, { ...request, revision: 1 })).toEqual({
    status: 'no_package',
  });
  expect(
    await test.db.select().from(cmi5Packages).where(eq(cmi5Packages.courseId, courseId)),
  ).toEqual(attached);
});

it('requires a fresh view before attaching to a course published meanwhile', async () => {
  const organisationId = await seedOrganisation(test.db);
  const actor = { organisationId, id: null, requestId: null };
  const { id: moduleId, courseId } = await moduleFor(organisationId);
  await test.db.insert(courseItems).values({
    ...LINK_ITEM,
    organisationId,
    courseId,
    moduleId,
    position: 0,
  });
  const item = await storeLibraryPackage(db(), actor, {
    kind: 'cmi5',
    title: 'Safety',
    files,
    storagePrefix: `cmi5/${organisationId}/${randomUUID()}/${randomUUID()}/`,
    entries: [{ title: 'First', structure: {}, warnings: [] }],
  });
  const request = { libraryItemId: item.id, courseId, moduleId, revision: 0, wasPublished: false };
  expect(await publishModules(db(), actor, courseId, request.revision)).toMatchObject({
    status: 'updated',
    course: { published: true, modulesRevision: request.revision },
  });

  expect(await attachLibraryPackage(db(), actor, request)).toEqual({
    status: 'published_meanwhile',
  });
  expect(await test.db.$count(courseItems, eq(courseItems.courseId, courseId))).toBe(1);
  expect(await test.db.$count(cmi5Packages, eq(cmi5Packages.courseId, courseId))).toBe(0);
  expect(await attachLibraryPackage(db(), actor, { ...request, wasPublished: true })).toMatchObject(
    {
      status: 'attached',
    },
  );
});

it('cannot attach a library package to a deleted course', async () => {
  const organisationId = await seedOrganisation(test.db);
  const actor = { organisationId, id: null, requestId: null };
  const { id: moduleId, courseId } = await moduleFor(organisationId);
  const packageItem = await storeLibraryPackage(db(), actor, {
    kind: 'cmi5',
    title: 'Safety',
    files,
    storagePrefix: `cmi5/${organisationId}/${randomUUID()}/${randomUUID()}/`,
    entries: [{ title: 'First', structure: {}, warnings: [] }],
  });
  expect(await deleteCourse(db(), actor, courseId)).toBe('deleted');
  const request = {
    libraryItemId: packageItem.id,
    courseId,
    moduleId,
    revision: 0,
    wasPublished: false,
  };
  expect(await attachLibraryPackage(db(), actor, request)).toEqual({ status: 'not_found' });
  expect(await test.db.$count(courseItems, eq(courseItems.courseId, courseId))).toBe(0);
  expect(await test.db.$count(cmi5Packages, eq(cmi5Packages.courseId, courseId))).toBe(0);
});
