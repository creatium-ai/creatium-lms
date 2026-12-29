import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { launchCmi5 } from '../../__tests__/cmi5-seeds.js';
import { seedCourse, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import { LINK_ITEM, seedModule } from '../../__tests__/module-seeds.js';
import { launchScorm } from '../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { companyStorageBytes } from '../../company-storage.js';
import { deleteCourse } from '../../courses/delete.js';
import * as totals from '../../courses/items/total.js';
import { publishModules } from '../../courses/modules/publish.js';
import { findCourseModules } from '../../courses/modules/read.js';
import {
  cmi5Packages,
  courseItems,
  enrolments,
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

it.each([
  { kind: 'scorm', launch: launchScorm },
  { kind: 'cmi5', launch: launchCmi5 },
] as const)('keeps $kind attempts separate after archiving the shared package', async (runtime) => {
  const organisationId = await seedOrganisation(test.db);
  const actor = { organisationId, id: null, requestId: null };
  const userId = await seedPerson(test.db, organisationId, { status: 'active' });
  const modules = [await moduleFor(organisationId), await moduleFor(organisationId)];
  const storagePrefix = `${runtime.kind}/${organisationId}/${randomUUID()}/${randomUUID()}/`;
  const common = { title: 'Safety', storagePrefix, files };
  const entry = { title: 'Fire safety', warnings: [] };
  const item = await storeLibraryPackage(
    db(),
    actor,
    runtime.kind === 'scorm'
      ? {
          ...common,
          kind: 'scorm',
          entries: [{ ...entry, scormVersion: '1.2', launchHref: 'index.html', settings: {} }],
        }
      : {
          ...common,
          kind: 'cmi5',
          entries: [{ ...entry, structure: { id: 'https://example.test/course' } }],
        },
  );
  const copies: { enrolment: SeededEnrolment; itemId: string }[] = [];
  for (const { id: moduleId, courseId } of modules) {
    const attached = await attachLibraryPackage(db(), actor, {
      libraryItemId: item.id,
      courseId,
      moduleId,
      revision: 0,
      wasPublished: false,
    });
    if (attached.status !== 'attached' || !('itemIds' in attached)) {
      throw new Error(`Could not attach ${runtime.kind}: ${attached.status}`);
    }
    expect(await publishModules(db(), actor, courseId)).toMatchObject({ status: 'updated' });
    const [{ id }] = await test.db
      .insert(enrolments)
      .values({ organisationId, userId, courseId })
      .returning();
    copies.push({
      enrolment: { id, organisationId, userId, courseId },
      itemId: attached.itemIds[0],
    });
  }
  expect(await setLibraryItemArchived(db(), actor, item.id, true)).toMatchObject({
    archivedAt: expect.anything(),
  });

  const launch = ({ enrolment, itemId }: (typeof copies)[number]) =>
    runtime.launch(db(), enrolment, { itemId });
  const [first, second] = await Promise.all(copies.map(launch));
  expect(first.attemptId).not.toBe(second.attemptId);
  expect(first.packageId).not.toBe(second.packageId);
  const table = runtime.kind === 'scorm' ? scormPackages : cmi5Packages;
  const rows = await test.db.select().from(table).where(eq(table.storagePrefix, storagePrefix));
  expect(rows).toHaveLength(3);
  for (const [index, played] of [first, second].entries()) {
    expect(rows.find(({ id }) => id === played.packageId)).toMatchObject({
      courseId: copies[index].enrolment.courseId,
      itemId: copies[index].itemId,
    });
  }
  const resumed = await launch(copies[0]);
  expect(resumed).toMatchObject({ attemptId: first.attemptId, packageId: first.packageId });
  if (runtime.kind === 'cmi5') {
    if (!('registrationId' in first) || !('registrationId' in second)) {
      throw new Error('Both cmi5 launches must have a registration');
    }
    expect(first.registrationId).toBeTruthy();
    expect(second.registrationId).toBeTruthy();
    expect(first.registrationId).not.toBe(second.registrationId);
    expect(resumed).toMatchObject({ registrationId: first.registrationId });
  }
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

it.each(['scorm', 'cmi5'] as const)(
  'attaches the %s entries in manifest order with one settlement and revision',
  async (kind) => {
    const organisationId = await seedOrganisation(test.db);
    const actor = { organisationId, id: null, requestId: null };
    const { id: moduleId, courseId } = await moduleFor(organisationId);
    await test.db
      .insert(courseItems)
      .values({ ...LINK_ITEM, organisationId, courseId, moduleId, position: 0 });
    const published = await publishModules(db(), actor, courseId);
    if (published.status !== 'updated') {
      throw new Error(`Could not publish fixture: ${published.status}`);
    }
    const revision = published.course.modulesRevision;
    const entries = ['Zulu', 'Alpha'].map((title) => ({ title, warnings: [] }));
    const common = {
      title: 'Package',
      storagePrefix: `${kind}/${organisationId}/${randomUUID()}/`,
      files,
    };
    const item = await storeLibraryPackage(
      db(),
      actor,
      kind === 'scorm'
        ? {
            ...common,
            kind,
            entries: entries.map((entry) => ({
              ...entry,
              scormVersion: '1.2',
              launchHref: 'index.html',
              settings: {},
            })),
          }
        : { ...common, kind, entries: entries.map((entry) => ({ ...entry, structure: {} })) },
    );
    const settle = vi.spyOn(totals, 'settleCourse');
    try {
      const attached = await attachLibraryPackage(db(), actor, {
        libraryItemId: item.id,
        courseId,
        moduleId,
        revision,
        wasPublished: true,
      });
      if (attached.status !== 'attached' || !('itemIds' in attached)) {
        throw new Error(`Could not attach fixture: ${attached.status}`);
      }
      expect(await findCourseModules(db(), organisationId, courseId)).toMatchObject({
        revision: revision + 1,
        modules: [
          {
            id: moduleId,
            items: [
              { title: LINK_ITEM.title },
              ...entries.map(({ title }, index) => ({ id: attached.itemIds[index], kind, title })),
            ],
          },
        ],
      });
      expect(settle).toHaveBeenCalledExactlyOnceWith(expect.anything(), courseId);
    } finally {
      settle.mockRestore();
    }
  },
);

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
