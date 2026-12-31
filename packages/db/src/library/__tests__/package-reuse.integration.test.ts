import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { launchCmi5 } from '../../__tests__/cmi5-seeds.js';
import { expireRemovedLessons } from '../../__tests__/course-item-seeds.js';
import { seedCourse, stored } from '../../__tests__/course-seeds.js';
import { LINK_ITEM, seedModule } from '../../__tests__/module-seeds.js';
import { commitCounting, launchScorm } from '../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { companyStorageBytes } from '../../company-storage.js';
import { changeCmi5Session, findCmi5File } from '../../courses/cmi5/session.js';
import { deleteCourse } from '../../courses/delete.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import * as totals from '../../courses/items/total.js';
import { publishModules } from '../../courses/modules/publish.js';
import { findCourseModules } from '../../courses/modules/read.js';
import { findMovedFile, readMovedFiles, sizeOfMovedFiles } from '../../move/files.js';
import {
  attempts,
  auditEvents,
  cmi5PackageFiles,
  cmi5Packages,
  courses,
  courseItems,
  enrolments,
  libraryItems,
  MAX_MODULE_ITEMS,
  organisations,
  packageLeftovers,
  scormPackages,
} from '../../schema.js';
import { saveCourseModules } from '../../courses/modules/save.js';
import { packageLeftoversOf } from '../../courses/package-leftovers.js';
import { openScormPage } from '../../courses/scorm/page.js';
import { findScormFile } from '../../courses/scorm/session.js';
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
  const {
    actor,
    prefix: storagePrefix,
    holder,
    removed,
    remaining,
  } = await attachCopies(runtime.kind, organisationId);
  const userId = await seedPerson(test.db, organisationId, { status: 'active' });
  const copies = await Promise.all(
    [removed, remaining].map(async ({ courseId, itemId }) => {
      expect(await publishModules(db(), actor, courseId)).toMatchObject({ status: 'updated' });
      const [enrolment] = await test.db
        .insert(enrolments)
        .values({ organisationId, userId, courseId })
        .returning();
      return { enrolment, itemId };
    }),
  );
  expect(await setLibraryItemArchived(db(), actor, holder.id, true)).toMatchObject({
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
  const revision = () =>
    test.db
      .select({ value: courses.modulesRevision })
      .from(courses)
      .where(eq(courses.id, courseId));
  const [before] = await revision();
  const audit = () => test.db.$count(auditEvents, eq(auditEvents.organisationId, organisationId));
  const auditsBefore = await audit();
  const filesBefore = await test.db.$count(cmi5PackageFiles);
  expect(await attachLibraryPackage(db(), actor, request)).toEqual({ status: 'module_full' });
  expect(await revision()).toEqual([before]);
  expect(await audit()).toBe(auditsBefore);
  expect(await test.db.$count(cmi5PackageFiles)).toBe(filesBefore);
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

type PackageKind = 'scorm' | 'cmi5';

async function libraryHolder(kind: PackageKind, organisationId: string) {
  const actor = { organisationId, id: null, requestId: null };
  const prefix = `${kind}/${organisationId}/${randomUUID()}/${randomUUID()}/`;
  const common = { title: 'Safety', storagePrefix: prefix, files };
  const entry = { title: 'Safety', warnings: [] };
  const holder = await storeLibraryPackage(
    db(),
    actor,
    kind === 'scorm'
      ? {
          ...common,
          kind,
          entries: [{ ...entry, scormVersion: '1.2', launchHref: 'index.html', settings: {} }],
        }
      : {
          ...common,
          kind,
          entries: [{ ...entry, structure: { id: 'https://example.test/course' } }],
        },
  );
  return { actor, prefix, holder };
}

async function attachCopies(kind: PackageKind, organisationId: string) {
  const { actor, prefix, holder } = await libraryHolder(kind, organisationId);
  const copies = [];
  for (const { courseId, id: moduleId } of [
    await moduleFor(organisationId),
    await moduleFor(organisationId),
  ]) {
    const attached = await attachLibraryPackage(db(), actor, {
      libraryItemId: holder.id,
      courseId,
      moduleId,
      revision: 0,
      wasPublished: false,
    });
    if (attached.status !== 'attached' || !('itemIds' in attached)) {
      throw new Error(`Could not attach package: ${attached.status}`);
    }
    copies.push({ courseId, moduleId, itemId: attached.itemIds[0] });
  }
  const [removed, remaining] = copies;
  return { actor, prefix, holder, removed, remaining };
}

async function enrol(organisationId: string, courseId: string) {
  const userId = await seedPerson(test.db, organisationId, { status: 'active' });
  const [row] = await test.db
    .insert(enrolments)
    .values({ organisationId, userId, courseId })
    .returning();
  return row;
}

async function reportScorm(learners: Awaited<ReturnType<typeof enrol>>[], itemId: string) {
  const [first, second] = await Promise.all(
    learners.map((row) => launchScorm(db(), row, { itemId })),
  );
  expect(first.packageId).toBe(second.packageId);
  expect(await openScormPage(db(), first)).toMatchObject({ status: 'open', session: { page: 1 } });
  expect(
    await commitCounting(db(), first.tokenHash, { page: 1 }, { completed: true, settled: true }),
  ).toMatchObject({ status: 'stored' });
  return [first, second] as const;
}

async function reportCmi5(learners: Awaited<ReturnType<typeof enrol>>[], itemId: string) {
  const [first, second] = await Promise.all(
    learners.map((row) => launchCmi5(db(), row, { itemId })),
  );
  expect(first.packageId).toBe(second.packageId);
  expect(first.registrationId).not.toBe(second.registrationId);
  expect(
    await changeCmi5Session(db(), first.grantId, async () => ({
      answer: 'reported',
      changes: { result: { completed: true, progress: 1, totalTimeSeconds: 0 } },
    })),
  ).toBe('reported');
  return [first, second] as const;
}

it.each([
  { kind: 'scorm', table: scormPackages, report: reportScorm, findFile: findScormFile },
  { kind: 'cmi5', table: cmi5Packages, report: reportCmi5, findFile: findCmi5File },
] as const)(
  'keeps $kind files and learner results after removing one copy',
  async ({ kind, table, report, findFile }) => {
    const organisationId = await seedOrganisation(test.db);
    const { actor, prefix, removed, remaining } = await attachCopies(kind, organisationId);
    expect(await publishModules(db(), actor, remaining.courseId)).toMatchObject({
      status: 'updated',
    });
    const learners = await Promise.all([
      enrol(organisationId, remaining.courseId),
      enrol(organisationId, remaining.courseId),
    ]);
    const [reported, untouched] = await report(learners, remaining.itemId);
    const read = (id: string) => test.db.select().from(attempts).where(eq(attempts.id, id));
    const before = await read(reported.attemptId);
    expect(before).toMatchObject([
      { enrolmentId: learners[0].id, progress: 1, completedAt: expect.any(Date) },
    ]);
    const draft = await findCourseModules(db(), organisationId, removed.courseId);
    if (!draft) {
      throw new Error('Could not read the draft to remove the package');
    }
    expect(
      await saveCourseModules(db(), actor, {
        courseId: removed.courseId,
        revision: draft.revision,
        modules: [{ id: removed.moduleId, title: 'Module', items: [] }],
      }),
    ).toMatchObject({ status: 'saved' });
    expect(await test.db.$count(table, eq(table.itemId, removed.itemId))).toBe(1);
    const [hidden] = await test.db
      .select()
      .from(courseItems)
      .where(eq(courseItems.id, removed.itemId));
    expect(hidden).toMatchObject({ moduleId: null, removedAt: expect.any(Date) });
    expect(await expireRemovedLessons(db(), removed.courseId)).toEqual({ deleted: 1, released: 0 });
    expect(await test.db.$count(table, eq(table.itemId, removed.itemId))).toBe(0);
    expect(await test.db.$count(packageLeftovers, eq(packageLeftovers.storagePrefix, prefix))).toBe(
      1,
    );
    expect((await packageLeftoversOf(db())).map((row) => row.storagePrefix)).not.toContain(prefix);
    expect(await findFile(db(), untouched, 'index.html')).toMatchObject({
      userId: learners[1].userId,
      storageKey: `${prefix}index.html`,
    });
    expect(await read(reported.attemptId)).toEqual(before);
    expect(await read(untouched.attemptId)).toMatchObject([
      { enrolmentId: learners[1].id, progress: 0, completedAt: null },
    ]);
  },
);

it.each([
  { kind: 'scorm', table: scormPackages },
  { kind: 'cmi5', table: cmi5Packages },
] as const)(
  'keeps shared $kind files until the last deleted course is purged',
  async ({ kind, table }) => {
    const organisationId = await seedOrganisation(test.db);
    const { actor, prefix, holder, removed, remaining } = await attachCopies(kind, organisationId);
    await setLibraryItemArchived(db(), actor, holder.id, true);
    const erase = async (courseId: string) => {
      const deletion = await stored.deletion(test.db, courseId);
      expect(await deleteCourseForGood(db(), actor, courseId, deletion)).toBe('deleted');
    };
    const leftovers = async () => (await packageLeftoversOf(db())).map((row) => row.storagePrefix);

    expect(await deleteCourse(db(), actor, removed.courseId)).toBe('deleted');
    await erase(removed.courseId);
    expect(await deleteCourse(db(), actor, remaining.courseId)).toBe('deleted');
    expect(await test.db.$count(packageLeftovers, eq(packageLeftovers.storagePrefix, prefix))).toBe(
      1,
    );
    expect(await leftovers()).not.toContain(prefix);

    // Drop the holder in the fixture alone so only the restorable course references these bytes.
    await test.db.delete(libraryItems).where(eq(libraryItems.id, holder.id));
    expect(await test.db.$count(table, eq(table.storagePrefix, prefix))).toBe(1);
    expect(await leftovers()).not.toContain(prefix);

    await erase(remaining.courseId);
    expect(await test.db.$count(table, eq(table.storagePrefix, prefix))).toBe(0);
    expect(await leftovers()).toContain(prefix);
  },
);

it.each([
  { kind: 'scorm', table: scormPackages },
  { kind: 'cmi5', table: cmi5Packages },
] as const)(
  'exports the archived $kind holder once after its only course is purged',
  async ({ kind, table }) => {
    const organisationId = await seedOrganisation(test.db);
    const { actor, prefix, holder } = await libraryHolder(kind, organisationId);
    const expectOneFile = async () => {
      const page = await readMovedFiles(db(), organisationId);
      expect(page).toMatchObject({
        files: [
          { of: kind, path: files[0].pathKey, key: prefix + files[0].path, size: files[0].size },
        ],
        next: null,
      });
      const [file] = page.files;
      expect(await findMovedFile(db(), organisationId, file)).toEqual(file);
      expect(await sizeOfMovedFiles(db(), organisationId)).toEqual({
        files: 1,
        bytes: files[0].size,
      });
      return file;
    };
    const before = await expectOneFile();
    const { courseId, id: moduleId } = await moduleFor(organisationId);
    expect(
      await attachLibraryPackage(db(), actor, {
        libraryItemId: holder.id,
        courseId,
        moduleId,
        revision: 0,
        wasPublished: false,
      }),
    ).toMatchObject({ status: 'attached' });
    expect(await test.db.$count(table, eq(table.storagePrefix, prefix))).toBe(2);
    await expectOneFile();

    expect(await setLibraryItemArchived(db(), actor, holder.id, true)).toMatchObject({
      archivedAt: expect.any(Date),
    });
    await expectOneFile();
    expect(await deleteCourse(db(), actor, courseId)).toBe('deleted');
    const deletion = await stored.deletion(test.db, courseId);
    expect(await deleteCourseForGood(db(), actor, courseId, deletion)).toBe('deleted');
    expect(await test.db.$count(table, eq(table.storagePrefix, prefix))).toBe(1);
    expect(await expectOneFile()).toEqual(before);
  },
);
