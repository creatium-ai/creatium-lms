import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  CourseModules,
  ErrorBody,
  ItemLaunchResponse,
  MAX_MODULE_ITEMS,
  RemovedItemList,
  RestorableCourseList,
  SavedPage,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openRealPostgres,
  seedCourse,
  seedItem,
  seedLibraryItem,
  seedModule,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
  type RealPostgres,
} from '@open-lms/db/testing';
import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { meetAt, POSTGRES_URL, statusesOf } from '../../__tests__/at-once.js';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { COMPLETED, courseXml, start } from '../../cmi5/__tests__/cmi5-world.js';
import { CMI5_MANIFEST } from '../../cmi5/course-structure.js';
import {
  commit,
  openPlayerWorld,
  sessionOf,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { manifest12 } from '../../scorm/package/__tests__/packages.js';
import { DEFAULT_LIMITS } from '../../scorm/package/limits.js';
import { SCORM_MANIFEST } from '../../scorm/package/manifest.js';
import { sweepPackages } from '../../scorm/package/sweep.js';
import { registerLibraryPackageAttach } from '../library-package-attach.js';

let fixture: PlayerWorld;
let real: RealPostgres | undefined;
beforeAll(async () => {
  real = POSTGRES_URL ? await openRealPostgres(POSTGRES_URL, 'library_package_attach') : undefined;
  const on = real && (real as unknown as OpenTestDb);
  fixture = await openPlayerWorld(undefined, undefined, { on });
});
afterAll(() => fixture.close());

const titles = ['Zebra first', 'Apple second'];
type Kind = 'scorm' | 'cmi5';

const scormFixture = SCORM_MANIFEST.read(manifest12(), DEFAULT_LIMITS);
const cmi5Fixture = CMI5_MANIFEST.read(courseXml(), DEFAULT_LIMITS);

async function seedPackage(org: string, kind: Kind, ordered = false) {
  const db = fixture.db;
  const libraryItemId = await seedLibraryItem(db, org, {
    kind,
    title: 'Safety training',
    contentUrl: null,
    completionRule: 'content_reports',
  });
  const storagePrefix = `${kind}/${org}/${libraryItemId}/${randomUUID()}/`;
  await fixture.store.put(`${storagePrefix}index.html`, Readable.from(['0123456789']), {
    length: 10,
    contentType: 'text/html',
  });
  for (const [index, title] of titles.entries()) {
    const values = {
      id: randomUUID(),
      organisationId: org,
      libraryItemId,
      libraryKind: kind,
      title,
      version: index + 1,
      fileCount: 1,
      totalBytes: 10,
      storagePrefix,
    };
    const file = {
      packageId: values.id,
      path: 'index.html',
      pathKey: 'index.html',
      size: 10,
      contentType: 'text/html',
    };
    if (kind === 'scorm') {
      await db.insert(schema.scormPackages).values({
        ...values,
        scormVersion: scormFixture.settings.scormVersion,
        launchHref: scormFixture.launchHref,
        settings: scormFixture.settings,
        ...(ordered && {
          lessonOrder: index === 0 ? { identifier: 'A' } : { identifier: 'B', rule: { id: 'A' } },
        }),
      });
      await db.insert(schema.scormPackageFiles).values(file);
    } else {
      await db.insert(schema.cmi5Packages).values({ ...values, structure: cmi5Fixture.course });
      await db.insert(schema.cmi5PackageFiles).values(file);
    }
  }
  return { libraryItemId, storagePrefix };
}

async function target(org: string) {
  const courseId = await seedCourse(fixture.db, org, {
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });
  const { id: moduleId } = await seedModule(fixture.db, { courseId, organisationId: org });
  return { courseId, moduleId };
}

async function sender(org: string, permitted = true, available = true) {
  const id = await seedPerson(fixture.db, org, { status: 'active' });
  const { app } = testApp(
    (api) =>
      registerLibraryPackageAttach(api, () => fixture.db, available ? fixture.store : undefined),
    signedInAs({
      ...PERSON,
      organisationId: org,
      id,
      permissions: permitted ? ['courses.manage'] : [],
    }),
  );
  return ({ courseId, moduleId }: Awaited<ReturnType<typeof target>>, body: object) =>
    request(app).post(`/courses/${courseId}/modules/${moduleId}/library-package`).send(body);
}

const bodyFor = (libraryItemId: string) => ({ libraryItemId, revision: 0, wasPublished: false });

async function completeFirst(
  kind: Kind,
  learner: Awaited<ReturnType<PlayerWorld['actor']>>,
  courseId: string,
  itemId: string,
) {
  if (kind === 'cmi5') {
    const au = await start(fixture, { courseId, learner, itemId });
    expect((await au.post(au.says('initialized'), au.says('completed', COMPLETED))).status).toBe(
      200,
    );
    return;
  }
  const launched = ItemLaunchResponse.parse(
    (await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`)).body,
  );
  const { pathname: path, hostname: host } = new URL(launched.scorm?.playerUrl ?? '');
  const played = { attemptId: launched.attempt.attemptId, path, host, page: 0 };
  expect((await sessionOf(fixture, played)).status).toBe(200);
  expect((await commit(fixture, played, 0, { 'cmi.core.lesson_status': 'completed' })).status).toBe(
    200,
  );
}

it.each(['scorm', 'cmi5'] as const)(
  'attaches %s entries in manifest order with separate course owners',
  async (kind) => {
    const db = fixture.db;
    const org = fixture.org;
    const packageItem = await seedPackage(org, kind);
    const attach = await sender(org);
    const first = await target(org);
    const second = await target(org);
    const body = bodyFor(packageItem.libraryItemId);
    const dormant = await fixture.author.call(
      'post',
      `/courses/${first.courseId}/modules/${first.moduleId}/library-package`,
      body,
    );
    expect(dormant.status).toBe(404);

    const items = [];
    for (const each of [first, second]) {
      const response = await attach(each, body);
      expect(response.status).toBe(200);
      const saved = CourseModules.parse(response.body);
      expect(saved.revision).toBe(1);
      expect(saved.modules[0].items.map(({ title }) => title)).toEqual(titles);
      expect(saved.modules[0].items.map(({ content }) => content.kind)).toEqual([kind, kind]);
      items.push(saved.modules[0].items[0].id);
    }
    const retry = await attach(first, body);
    expect(retry.status).toBe(409);
    expect(ErrorBody.parse(retry.body).error.code).toBe('modules_changed');

    const table = kind === 'scorm' ? schema.scormPackages : schema.cmi5Packages;
    const rows = await db
      .select()
      .from(table)
      .where(eq(table.storagePrefix, packageItem.storagePrefix));
    expect(rows).toHaveLength(6);
    expect(rows.filter(({ courseId }) => courseId === null)).toHaveLength(2);
    expect(rows.filter(({ courseId }) => courseId === first.courseId)).toHaveLength(2);
    expect(rows.filter(({ courseId }) => courseId === second.courseId)).toHaveLength(2);
    expect(new Set(rows.map(({ id }) => id)).size).toBe(6);
    expect(new Set(rows.map(({ storagePrefix }) => storagePrefix))).toEqual(
      new Set([packageItem.storagePrefix]),
    );
    expect(
      [...fixture.store.objects.keys()].filter((key) => key.startsWith(packageItem.storagePrefix)),
    ).toEqual([`${packageItem.storagePrefix}index.html`]);

    const learner = await fixture.actor();
    for (const { courseId } of [first, second]) {
      expect((await fixture.author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
      await db
        .insert(schema.enrolments)
        .values({ organisationId: org, userId: learner.id, courseId });
    }
    await completeFirst(kind, learner, first.courseId, items[0]);
    const firstOutline = await learner.call('get', `/me/courses/${first.courseId}/outline`);
    const secondOutline = await learner.call('get', `/me/courses/${second.courseId}/outline`);
    expect(firstOutline.body).toMatchObject({ itemCounts: { completed: 1 } });
    expect(secondOutline.body).toMatchObject({ itemCounts: { completed: 0 } });
  },
);

it.skipIf(!POSTGRES_URL).each(['scorm', 'cmi5'] as const)(
  'accepts only one concurrent %s attachment at the same course revision',
  async (kind) => {
    if (!real) {
      throw new Error('The native PostgreSQL fixture was not opened');
    }
    const { db, org } = fixture;
    const packageItem = await seedPackage(org, kind);
    const destination = await target(org);
    const attach = await sender(org);
    const body = bodyFor(packageItem.libraryItemId);
    // The first writer waits to insert while holding the course row the second needs.
    const answers = await meetAt(real, 'course_items', [
      () => attach(destination, body),
      () => attach(destination, body),
    ]);
    expect(statusesOf(answers).sort()).toEqual([200, 409]);
    const saved = CourseModules.parse(answers.find(({ status }) => status === 200)?.body);
    expect(saved.revision).toBe(1);
    expect(saved.modules[0].items.map(({ title }) => title)).toEqual(titles);
    const refused = ErrorBody.parse(answers.find(({ status }) => status === 409)?.body);
    expect(refused.error.code).toBe('modules_changed');

    const { courses, courseItems } = schema;
    const [course] = await db.select().from(courses).where(eq(courses.id, destination.courseId));
    expect(course?.modulesRevision).toBe(1);
    const items = await db
      .select()
      .from(courseItems)
      .where(eq(courseItems.courseId, destination.courseId));
    expect(items).toHaveLength(titles.length);
    const table = kind === 'scorm' ? schema.scormPackages : schema.cmi5Packages;
    const files = kind === 'scorm' ? schema.scormPackageFiles : schema.cmi5PackageFiles;
    const packages = await db.select().from(table).where(eq(table.courseId, destination.courseId));
    expect(packages).toHaveLength(titles.length);
    expect(new Set(packages.map(({ itemId }) => itemId))).toEqual(
      new Set(items.map(({ id }) => id)),
    );
    expect(
      await db.$count(
        files,
        inArray(
          files.packageId,
          packages.map(({ id }) => id),
        ),
      ),
    ).toBe(titles.length);
  },
);

async function purgeCourse(courseId: string) {
  const { author } = fixture;
  expect((await author.call('delete', `/courses/${courseId}`)).status).toBe(200);
  const list = await author.call('get', '/deleted-courses');
  const deleted = RestorableCourseList.parse(list.body).items.find(({ id }) => id === courseId);
  if (!deleted) {
    throw new Error('The deleted course was not listed');
  }
  const purged = await author.call(
    'delete',
    `/deleted-courses/${courseId}?deletion=${deleted.deletion}`,
  );
  expect(purged.status).toBe(200);
}

async function sweepDuringAttachment(
  pg: RealPostgres,
  attach: () => PromiseLike<{ status: number }>,
) {
  const gate = await pg.pool.connect();
  try {
    await gate.query('begin');
    await gate.query('lock table "course_items" in share mode');
    const attached = Promise.resolve(attach());
    try {
      await vi.waitFor(
        async () => {
          const waiting = await pg.pool.query(`
          select 1 from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'
            and query like 'insert into "course_items"%'
        `);
          expect(waiting.rowCount).toBe(1);
        },
        { timeout: 10_000, interval: 30 },
      );
      const { db, store } = fixture;
      expect(await sweepPackages(db, store, () => undefined)).toEqual({ succeeded: 1, failed: 0 });
    } finally {
      await gate.query('rollback');
      expect((await attached).status).toBe(200);
    }
  } finally {
    gate.release(true);
  }
}

it.skipIf(!POSTGRES_URL).each(['scorm', 'cmi5'] as const)(
  'sweeps only unused prefixes while a second course attaches %s',
  async (kind) => {
    if (!real) {
      throw new Error('The native PostgreSQL fixture was not opened');
    }
    const { db, org, store } = fixture;
    const source = await seedPackage(org, kind);
    const prior = await target(org);
    const next = await target(org);
    const attach = await sender(org);
    const body = bodyFor(source.libraryItemId);
    expect((await attach(prior, body)).status).toBe(200);
    await purgeCourse(prior.courseId);

    const { packageLeftovers } = schema;
    const queued = (prefix: string) =>
      db.$count(packageLeftovers, eq(packageLeftovers.storagePrefix, prefix));
    const packages = kind === 'scorm' ? schema.scormPackages : schema.cmi5Packages;
    const copies = () => db.$count(packages, eq(packages.storagePrefix, source.storagePrefix));
    expect(
      await db.$count(
        packageLeftovers,
        and(
          eq(packageLeftovers.storagePrefix, source.storagePrefix),
          lte(packageLeftovers.removedAt, sql`now()`),
        ),
      ),
    ).toBe(1);
    expect(store.objects.has(`${source.storagePrefix}index.html`)).toBe(true);
    expect(await copies()).toBe(titles.length);
    const orphan = `${kind}/${org}/${randomUUID()}/${randomUUID()}/`;
    await store.put(`${orphan}index.html`, Readable.from(['x']), {
      length: 1,
      contentType: 'text/html',
    });
    await db.insert(packageLeftovers).values({
      organisationId: org,
      storagePrefix: orphan,
      removedAt: new Date(0),
    });

    await sweepDuringAttachment(real, () => attach(next, body));

    expect(store.objects.has(`${orphan}index.html`)).toBe(false);
    expect(await queued(orphan)).toBe(0);
    expect(store.objects.has(`${source.storagePrefix}index.html`)).toBe(true);
    expect(await queued(source.storagePrefix)).toBe(1);
    expect(await copies()).toBe(2 * titles.length);
    expect(
      await db.$count(schema.courseItems, eq(schema.courseItems.moduleId, next.moduleId)),
    ).toBe(titles.length);
  },
);

it('refuses an ordered package already in this course without changing it', async () => {
  const { db, org } = fixture;
  const source = await seedPackage(org, 'scorm', true);
  const destination = await target(org);
  const attach = await sender(org);
  const body = bodyFor(source.libraryItemId);
  const first = await attach(destination, body);
  expect(first.status).toBe(200);
  const { revision } = CourseModules.parse(first.body);
  const other = await target(org);
  expect((await attach(other, body)).status).toBe(200);

  const { courseItems, scormPackages, courses, auditEvents } = schema;
  const sameCourse = eq(courseItems.courseId, destination.courseId);
  const auditCount = () => db.$count(auditEvents, eq(auditEvents.targetId, destination.courseId));
  const auditsBefore = await auditCount();
  expect(
    (await attach({ ...destination, moduleId: other.moduleId }, { ...body, revision })).status,
  ).toBe(404);
  const refused = await attach(destination, { ...body, revision });
  expect(refused.status).toBe(422);
  expect(ErrorBody.parse(refused.body).error).toMatchObject({
    code: 'package_refused',
    details: [{ path: 'ordered_package_already_in_course' }],
  });
  expect(await auditCount()).toBe(auditsBefore);
  expect(await db.$count(courseItems, sameCourse)).toBe(2);
  expect(await db.$count(scormPackages, eq(scormPackages.courseId, destination.courseId))).toBe(2);
  expect(
    await db
      .select({ revision: courses.modulesRevision })
      .from(courses)
      .where(eq(courses.id, destination.courseId)),
  ).toEqual([{ revision }]);
});

it('does not expose the ordered attachment of a deleted course', async () => {
  const { db, org, author } = fixture;
  const source = await seedPackage(org, 'scorm', true);
  const destination = await target(org);
  const attach = await sender(org);
  const body = bodyFor(source.libraryItemId);
  expect((await attach(destination, body)).status).toBe(200);
  expect((await author.call('delete', `/courses/${destination.courseId}`)).status).toBe(200);

  const { auditEvents, courses, scormPackages } = schema;
  const auditCount = () => db.$count(auditEvents, eq(auditEvents.targetId, destination.courseId));
  const before = await auditCount();
  const [course] = await db.select().from(courses).where(eq(courses.id, destination.courseId));
  expect(course.deletedAt).not.toBeNull();
  const refused = await attach(destination, { ...body, revision: course.modulesRevision });
  expect(refused.status).toBe(404);
  expect(ErrorBody.parse(refused.body).error.code).toBe('not_found');
  expect(await auditCount()).toBe(before);
  expect(await db.$count(scormPackages, eq(scormPackages.courseId, destination.courseId))).toBe(2);
});

it('keeps SCORM prerequisites local when a shared course is restored', async () => {
  const { db, org, author } = fixture;
  const { libraryItemId } = await seedPackage(org, 'scorm', true);
  const attach = await sender(org);
  const learner = await fixture.actor();
  const copy = async () => {
    const course = await target(org);
    const response = await attach(course, bodyFor(libraryItemId));
    expect(response.status).toBe(200);
    const [first, second] = CourseModules.parse(response.body).modules[0].items;
    const { courseId } = course;
    return {
      publish: async () => {
        expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
        await db
          .insert(schema.enrolments)
          .values({ organisationId: org, userId: learner.id, courseId });
      },
      courseId,
      finishFirst: () => completeFirst('scorm', learner, courseId, first.id),
      launchSecond: () => learner.call('post', `/me/courses/${courseId}/items/${second.id}/launch`),
      attempts: () => db.select().from(schema.attempts).where(eq(schema.attempts.itemId, first.id)),
    };
  };
  const original = await copy();
  expect((await author.call('delete', `/courses/${original.courseId}`)).status).toBe(200);
  const other = await copy();
  await other.publish();
  await other.finishFirst();
  const completed = await other.attempts();
  expect(completed).toMatchObject([{ completedAt: expect.any(Date) }]);

  const restored = await author.call('post', `/deleted-courses/${original.courseId}/restore`);
  expect(restored.status).toBe(200);
  await original.publish();
  const blocked = await original.launchSecond();
  expect(blocked.status).toBe(409);
  expect(ErrorBody.parse(blocked.body).error.code).toBe('opens_after');
  expect((await other.launchSecond()).status).toBe(200);
  await original.finishFirst();
  expect((await original.launchSecond()).status).toBe(200);
  expect(await other.attempts()).toEqual(completed);
});

it.skipIf(!POSTGRES_URL)(
  'checks an ordered attachment again after its concurrent predecessor',
  async () => {
    if (!real) {
      throw new Error('The native PostgreSQL fixture was not opened');
    }
    const { db, org } = fixture;
    const source = await seedPackage(org, 'scorm', true);
    const destination = await target(org);
    const attach = await sender(org);
    const body = bodyFor(source.libraryItemId);
    const [first, second] = await meetAt(real, 'course_items', [
      () => attach(destination, body),
      () => attach(destination, { ...body, revision: 1 }),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(422);
    expect(ErrorBody.parse(second.body).error.details).toMatchObject([
      { path: 'ordered_package_already_in_course' },
    ]);
    expect(
      await db.$count(schema.courseItems, eq(schema.courseItems.courseId, destination.courseId)),
    ).toBe(2);
  },
);

it.each(['scorm', 'cmi5'] as const)(
  'can attach the same unordered %s package twice',
  async (kind) => {
    const { org } = fixture;
    const source = await seedPackage(org, kind);
    const destination = await target(org);
    const attach = await sender(org);
    const body = bodyFor(source.libraryItemId);
    const one = await attach(destination, body);
    expect(one.status).toBe(200);
    const { revision } = CourseModules.parse(one.body);
    const two = await attach(destination, { ...body, revision });
    expect(two.status).toBe(200);
    const saved = CourseModules.parse(two.body);
    expect(saved.revision).toBe(revision + 1);
    expect(saved.modules[0].items.map(({ title }) => title)).toEqual([...titles, ...titles]);
  },
);

async function editablePackage(ordered: boolean) {
  const { org, author } = fixture;
  const { libraryItemId } = await seedPackage(org, 'scorm', ordered);
  const destination = await target(org);
  const attach = await sender(org);
  const add = (revision: number, to = destination) =>
    attach(to, { ...bodyFor(libraryItemId), revision });
  const path = `/courses/${destination.courseId}/modules`;
  const read = async () => CourseModules.parse((await author.call('get', path)).body);
  const first = CourseModules.parse((await add(0)).body);
  const original = first.modules[0].items[0].id;
  const page = await author.call('post', '/lesson-pages', {
    doc: { type: 'doc', content: [{ type: 'package' }] },
  });
  const pageId = SavedPage.parse(page.body).id;
  const save = async (mode: 'links' | 'page' | 'remove', switchToLink?: string) => {
    const { revision, modules } = await read();
    const link = { kind: 'link', url: 'https://example.test/read', completionRule: 'on_confirm' };
    const items = modules[0].items
      .filter(
        ({ id }) => mode !== 'remove' || first.modules[0].items.some((item) => item.id === id),
      )
      .map(({ id, title }) => {
        const content = id === original && mode === 'page' ? { kind: 'scorm', pageId } : undefined;
        return { id, title, content: mode === 'links' || id === switchToLink ? link : content };
      });
    return author.call('put', path, {
      revision,
      modules: [{ id: destination.moduleId, title: 'Safety', items }],
    });
  };
  return { add, save, read, destination };
}

it('swaps ordered SCORM copies in one save while the dependent lesson stays active', async () => {
  const { add, save, read } = await editablePackage(true);
  const linked = CourseModules.parse((await save('links')).body);
  const attached = CourseModules.parse((await add(linked.revision)).body);
  const [original, sibling, copy, dependent] = attached.modules[0].items;

  // Bring back A while its copy leaves SCORM. B shares the upload, but has its own identifier.
  expect((await save('page', copy.id)).status).toBe(200);
  const saved = await read();
  expect(saved.revision).toBe(attached.revision + 1);
  expect(saved.modules[0].items).toMatchObject([
    { id: original.id, content: { kind: 'scorm' } },
    { id: sibling.id, content: { kind: 'link' } },
    { id: copy.id, content: { kind: 'link' } },
    { id: dependent.id, content: { kind: 'scorm' } },
  ]);
});

it('rejects restoring an ordered SCORM page over a live or recoverable copy without partial edits', async () => {
  const { add, save, read, destination } = await editablePackage(true);
  const linked = CourseModules.parse((await save('links')).body);
  expect((await add(linked.revision)).status).toBe(200);
  const { db } = fixture;
  const audits = () =>
    db.$count(schema.auditEvents, eq(schema.auditEvents.targetId, destination.courseId));
  const refused = async () => {
    const before = await read();
    const count = await audits();
    const reply = await save('page');
    expect(reply.status).toBe(409);
    expect(ErrorBody.parse(reply.body).error.details).toMatchObject([
      { path: 'ordered_package_already_in_course' },
    ]);
    expect(await read()).toEqual(before);
    expect(await audits()).toBe(count);
  };
  await refused();
  expect((await save('remove')).status).toBe(200);
  await refused();
});

it.each([true, false])(
  'allows a unique SCORM page after a kind change (ordered %s)',
  async (ordered) => {
    const { add, save } = await editablePackage(ordered);
    const linked = CourseModules.parse((await save('links')).body);
    const copy = ordered ? await add(0, await target(fixture.org)) : await add(linked.revision);
    expect(copy.status).toBe(200);
    expect((await save('page')).status).toBe(200);
  },
);

async function removeOrderedPackage() {
  const { org, author } = fixture;
  const source = await seedPackage(org, 'scorm', true);
  const destination = await target(org);
  const attach = await sender(org);
  const body = bodyFor(source.libraryItemId);
  const first = await attach(destination, body);
  expect(first.status).toBe(200);
  const modulesPath = `/courses/${destination.courseId}/modules`;
  const { revision, modules } = CourseModules.parse(first.body);
  const [, dependent] = modules[0].items;
  const clear = async (revision: number) => {
    const response = await author.call('put', modulesPath, {
      revision,
      modules: [{ id: destination.moduleId, title: 'Package module', items: [] }],
    });
    expect(response.status).toBe(200);
    return CourseModules.parse(response.body).revision;
  };
  const cleared = await clear(revision);
  return { destination, attach, body, clear, cleared, dependent };
}

it('reserves a removed ordered package until its original lessons can no longer be restored', async () => {
  const { db, author } = fixture;
  const { destination, attach, body, clear, cleared, dependent } = await removeOrderedPackage();
  const { courseId } = destination;
  const removedPath = `/courses/${courseId}/removed-items`;
  const ours = eq(schema.courseItems.courseId, courseId);
  const age = (hours: number) =>
    db
      .update(schema.courseItems)
      .set({ removedAt: sql`now() - make_interval(hours => ${hours})` })
      .where(ours);
  await age(719);
  const removed = RemovedItemList.parse((await author.call('get', removedPath)).body);
  const old = removed.items.find(({ id }) => id === dependent.id);
  if (!old) {
    throw new Error('The original dependent was not available to restore');
  }
  const restorePath = `${removedPath}/${old.id}/restore?removal=${encodeURIComponent(old.removal)}`;
  const refused = await attach(destination, { ...body, revision: cleared });
  expect(refused.status).toBe(422);
  expect(ErrorBody.parse(refused.body).error).toMatchObject({
    code: 'package_refused',
    details: [{ path: 'ordered_package_already_in_course' }],
  });
  expect(await db.$count(schema.courseItems, ours)).toBe(titles.length);

  const restored = await author.call('post', restorePath);
  expect(restored.status).toBe(200);
  const current = CourseModules.parse(restored.body);
  expect(current.revision).toBe(cleared + 1);
  expect(current.modules[0].items.map(({ id }) => id)).toEqual([dependent.id]);

  const removedAgain = await clear(current.revision);
  await age(721);
  expect(RemovedItemList.parse((await author.call('get', removedPath)).body).items).toEqual([]);
  expect((await author.call('post', restorePath)).status).toBe(404);
  const reattached = await attach(destination, { ...body, revision: removedAgain });
  expect(reattached.status).toBe(200);
  const saved = CourseModules.parse(reattached.body);
  expect(saved.revision).toBe(removedAgain + 1);
  expect(saved.modules[0].items.map(({ title }) => title)).toEqual(titles);
});

it('refuses forbidden, foreign, archived and stale attachments without course changes', async () => {
  const db = fixture.db;
  const org = await seedOrganisation(db);
  const other = await seedOrganisation(db);
  const localPackage = await seedPackage(org, 'scorm');
  const foreignPackage = await seedPackage(other, 'cmi5');
  const destination = await target(org);
  const foreignDestination = await target(other);
  const otherModule = await target(org);
  const attach = await sender(org);
  const [before] = await db
    .select()
    .from(schema.courses)
    .where(eq(schema.courses.id, destination.courseId));
  const auditCount = () =>
    db.$count(schema.auditEvents, eq(schema.auditEvents.organisationId, org));
  const auditsBefore = await auditCount();

  expect(
    (await (await sender(org, false))(destination, bodyFor(localPackage.libraryItemId))).status,
  ).toBe(403);
  const disabled = await (
    await sender(org, true, false)
  )(destination, bodyFor(localPackage.libraryItemId));
  expect(ErrorBody.parse(disabled.body).error.code).toBe('content_unavailable');
  expect((await attach(destination, bodyFor(foreignPackage.libraryItemId))).status).toBe(404);
  expect((await attach(foreignDestination, bodyFor(localPackage.libraryItemId))).status).toBe(404);
  for (const moduleId of [randomUUID(), otherModule.moduleId, foreignDestination.moduleId]) {
    expect(
      (await attach({ ...destination, moduleId }, bodyFor(localPackage.libraryItemId))).status,
    ).toBe(404);
  }
  expect(
    (await attach(destination, { ...bodyFor(localPackage.libraryItemId), revision: 1 })).status,
  ).toBe(409);
  await db
    .update(schema.libraryItems)
    .set({ archivedAt: new Date() })
    .where(eq(schema.libraryItems.id, localPackage.libraryItemId));
  expect((await attach(destination, bodyFor(localPackage.libraryItemId))).status).toBe(404);

  expect(await auditCount()).toBe(auditsBefore);
  expect(
    await db.$count(schema.courseItems, eq(schema.courseItems.courseId, destination.courseId)),
  ).toBe(0);
  expect(
    await db.select().from(schema.courses).where(eq(schema.courses.id, destination.courseId)),
  ).toEqual([before]);
});

it('requires fresh confirmation if the course was published after the author read it', async () => {
  const db = fixture.db;
  const org = fixture.org;
  const { courseId, moduleId } = await target(org);
  const source = await seedPackage(org, 'scorm');
  await seedItem(db, { id: moduleId, courseId, organisationId: org });
  const body = bodyFor(source.libraryItemId);
  const published = await fixture.author.call('post', `/courses/${courseId}/publish`);
  expect(published.status).toBe(200);
  const [before] = await db.select().from(schema.courses).where(eq(schema.courses.id, courseId));
  const auditCount = () => db.$count(schema.auditEvents, eq(schema.auditEvents.targetId, courseId));
  const auditsBefore = await auditCount();
  const attach = await sender(org);
  const refused = await attach({ courseId, moduleId }, body);
  expect(refused.status).toBe(409);
  expect(ErrorBody.parse(refused.body).error.details).toMatchObject([{ path: 'wasPublished' }]);
  expect(await auditCount()).toBe(auditsBefore);
  expect(await db.select().from(schema.courses).where(eq(schema.courses.id, courseId))).toEqual([
    before,
  ]);
  expect(await db.$count(schema.courseItems, eq(schema.courseItems.courseId, courseId))).toBe(1);
  expect(await db.$count(schema.scormPackages, eq(schema.scormPackages.courseId, courseId))).toBe(
    0,
  );
  expect((await attach({ courseId, moduleId }, { ...body, wasPublished: true })).status).toBe(200);
});

it('refuses a package that cannot fit without copying any of its entries', async () => {
  const db = fixture.db;
  const org = await seedOrganisation(db);
  const destination = await target(org);
  const item = await seedPackage(org, 'cmi5');
  await db.insert(schema.courseItems).values(
    Array.from({ length: MAX_MODULE_ITEMS - 1 }, (_, position) => ({
      kind: 'link' as const,
      title: 'Read the guide',
      contentUrl: 'https://example.test/guide',
      completionRule: 'on_confirm' as const,
      ...destination,
      organisationId: org,
      position,
    })),
  );
  const response = await (await sender(org))(destination, bodyFor(item.libraryItemId));
  expect(ErrorBody.parse(response.body).error.code).toBe('module_full');
  expect(
    await db.$count(schema.courseItems, eq(schema.courseItems.courseId, destination.courseId)),
  ).toBe(MAX_MODULE_ITEMS - 1);
  expect(
    await db.$count(
      schema.cmi5Packages,
      and(
        eq(schema.cmi5Packages.organisationId, org),
        eq(schema.cmi5Packages.courseId, destination.courseId),
      ),
    ),
  ).toBe(0);
});
