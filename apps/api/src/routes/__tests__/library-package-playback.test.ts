import { and, eq, lte, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  CourseModules,
  ErrorBody,
  ItemLaunchResponse,
  LibraryItem,
  RemovedItemList,
  RestorableCourseList,
  UploadedCmi5Item,
  UploadedLibraryPackage,
  UploadedScormItem,
} from '@open-lms/contracts';
import { attachLibraryPackage, schema } from '@open-lms/db';
import {
  openRealPostgres,
  seedLibraryItem,
  seedModule,
  stored,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { POSTGRES_URL } from '../../__tests__/at-once.js';
import { localRequest } from '../../__tests__/local-request.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Actor } from '../../__tests__/world.js';
import { cmi5Zip, COMPLETED, courseXml, start } from '../../cmi5/__tests__/cmi5-world.js';
import {
  commit,
  newCourse,
  openPlayerWorld,
  packageZip,
  sessionOf,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { manifest12 } from '../../scorm/package/__tests__/packages.js';
import { sweepPackages } from '../../scorm/package/sweep.js';
import { registerLibraryPackageUploadRoute } from '../library-package-upload.js';

type Kind = 'scorm' | 'cmi5';
let world: PlayerWorld;
beforeAll(async () => {
  const real = POSTGRES_URL ? await openRealPostgres(POSTGRES_URL, 'library_playback') : undefined;
  const on = real && (real as unknown as OpenTestDb);
  world = await openPlayerWorld(undefined, undefined, { on, libraryPackages: true });
});
afterAll(() => world.close());

async function attached(kind: Kind) {
  const { author, db, org } = world;
  const courseId = await newCourse(world);
  const { id: moduleId } = await seedModule(db, { courseId, organisationId: org });
  const path = `/courses/${courseId}/modules/${moduleId}/${kind}-package`;
  const bytes = kind === 'scorm' ? packageZip() : cmi5Zip();
  const uploaded = await author.upload(path, bytes, undefined, 'post');
  expect(uploaded.status).toBe(201);
  const shape = kind === 'scorm' ? UploadedScormItem : UploadedCmi5Item;
  const { itemId } = shape.parse(uploaded.body);

  // Reusable attachment has no production endpoint yet. Seed its link on a playable copy.
  const libraryItemId = await seedLibraryItem(db, org, {
    title: 'Archived during study',
    kind,
    contentUrl: null,
    completionRule: 'content_reports',
  });
  await db
    .update(schema.courseItems)
    .set({ libraryItemId })
    .where(eq(schema.courseItems.id, itemId));
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  return { courseId, itemId, libraryItemId };
}

async function begin(
  kind: Kind,
  { courseId, itemId }: { courseId: string; itemId: string },
  existing?: Actor,
) {
  const learner = existing ?? (await world.actor());
  await world.db
    .insert(schema.enrolments)
    .values({ organisationId: world.org, userId: learner.id, courseId });
  return beginEnrolled(kind, { courseId, itemId }, learner);
}

async function beginEnrolled(
  kind: Kind,
  { courseId, itemId }: { courseId: string; itemId: string },
  learner: Actor,
) {
  if (kind === 'cmi5') {
    const au = await start(world, { courseId, learner, itemId });
    expect((await au.post(au.says('initialized'))).status).toBe(200);
    return {
      learner,
      file: () => request(world.content).get(au.opened.url.pathname),
      finish: () => au.post(au.says('completed', COMPLETED)),
    };
  }
  const { playing } = await openScorm({ courseId, itemId }, learner);
  return {
    learner,
    file: () => request(world.content).get(`${playing.path}f/index.html`),
    finish: () => commit(world, playing, 0, { 'cmi.core.lesson_status': 'completed' }),
  };
}

async function openScorm(
  { courseId, itemId }: { courseId: string; itemId: string },
  learner: Actor,
) {
  const response = await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  expect(response.status).toBe(200);
  const { attempt, scorm } = ItemLaunchResponse.parse(response.body);
  const { hostname: host, pathname: path } = new URL(scorm?.playerUrl ?? '');
  const playing = { attemptId: attempt.attemptId, host, path, page: 0 };
  const session = await sessionOf(world, playing);
  expect(session.status).toBe(200);
  return { playing, session };
}

it.each(['scorm', 'cmi5'] as const)(
  'keeps existing and new %s sessions open after the library item is archived',
  async (kind) => {
    const lesson = await attached(kind);
    const active = await begin(kind, lesson);
    const archived = await world.author.call(
      'post',
      `/library-items/${lesson.libraryItemId}/archive`,
    );
    expect(archived.status).toBe(200);
    expect(LibraryItem.parse(archived.body)).toMatchObject({
      archivedAt: expect.any(String),
      usedInCourses: 1,
    });

    expect((await active.finish()).status).toBe(200);
    const fresh = await begin(kind, lesson);
    const url = `/me/courses/${lesson.courseId}/outline`;
    for (const [session, completed] of [
      [active, 1],
      [fresh, 0],
    ] as const) {
      const outline = await session.learner.call('get', url);
      expect(outline.status).toBe(200);
      expect(outline.body).toMatchObject({ itemCounts: { completed } });
    }
  },
);

async function uploadShared(kind: Kind, bytes = kind === 'scorm' ? packageZip() : cmi5Zip()) {
  const { org, db, store } = world;
  const principal = await seedPrincipal(world, org, 'author');
  const { app } = testApp(
    (api) => registerLibraryPackageUploadRoute(api, () => db, store),
    signedInAs(principal),
  );
  const response = await localRequest(
    app,
    'post',
    `/library-items/packages/${kind}?key=${crypto.randomUUID()}`,
    bytes,
    { 'content-type': 'application/zip', 'content-length': String(bytes.length) },
  );
  expect(response.status).toBe(201);
  return UploadedLibraryPackage.parse(response.body).id;
}

async function copyForCourse(libraryItemId: string) {
  const { author, db, org } = world;
  const courseId = await newCourse(world);
  const { id: moduleId } = await seedModule(db, { courseId, organisationId: org });
  const actor = { organisationId: org, id: author.id, requestId: null };
  const result = await attachLibraryPackage(db, actor, {
    libraryItemId,
    courseId,
    moduleId,
    revision: 0,
    wasPublished: false,
  });
  if (result.status !== 'attached') {
    throw new Error(`Could not attach library package: ${result.status}`);
  }
  return { courseId, itemId: result.itemIds[0] };
}

async function trash(courseId: string) {
  const { author } = world;
  expect((await author.call('delete', `/courses/${courseId}`)).status).toBe(200);
  const list = await author.call('get', '/deleted-courses');
  const entry = RestorableCourseList.parse(list.body).items.find(({ id }) => id === courseId);
  if (!entry) {
    throw new Error('The trashed course was not listed');
  }
  return entry.deletion;
}

async function playing(
  kind: Kind,
  course: Awaited<ReturnType<typeof copyForCourse>>,
  learner: Actor,
) {
  const { courseId, itemId } = course;
  expect((await world.author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const session = await begin(kind, course, learner);
  const { attempts } = schema;
  const result = async (completed: number) => {
    const response = await session.learner.call('get', `/me/courses/${courseId}/outline`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ itemCounts: { completed } });
    const rows = await world.db
      .select({
        id: attempts.id,
        enrolmentId: attempts.enrolmentId,
        progress: attempts.progress,
        completedAt: attempts.completedAt,
      })
      .from(attempts)
      .where(eq(attempts.itemId, itemId));
    expect(rows).toHaveLength(1);
    return rows[0];
  };
  return { ...session, result };
}

function certificatesFor(enrolmentId: string) {
  const awards = schema.courseCertificates;
  return world.db
    .select({ id: awards.id, shared: awards.shared })
    .from(awards)
    .where(eq(awards.enrolmentId, enrolmentId));
}

async function awardFor(learner: Actor, courseId: string, enrolmentId: string) {
  const rows = await certificatesFor(enrolmentId);
  expect(rows).toEqual([{ id: expect.any(String), shared: false }]);
  const id = rows[0]?.id;
  const response = await learner.call('get', `/me/courses/${courseId}/certificate`);
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.body).toMatchObject({ certificateId: id, status: 'valid' });
  return id;
}

it.each(['scorm', 'cmi5'] as const)(
  'awards separate certificates when a learner completes two courses sharing one %s package',
  async (kind) => {
    const libraryItemId = await uploadShared(kind);
    const first = await copyForCourse(libraryItemId);
    const second = await copyForCourse(libraryItemId);
    const learner = await world.actor();
    await world.db
      .update(schema.users)
      .set({ displayName: 'Taylor Reed' })
      .where(eq(schema.users.id, learner.id));
    for (const { courseId } of [first, second]) {
      const enabled = await world.author.call('put', `/courses/${courseId}/certificate-settings`, {
        settings: { enabled: true, validForMonths: null },
        was: { enabled: false },
      });
      expect(enabled.status).toBe(200);
    }
    const left = await playing(kind, first, learner);
    const right = await playing(kind, second, learner);
    expect((await left.finish()).status).toBe(200);
    const completed = await left.result(1);
    const original = await awardFor(learner, first.courseId, completed.enrolmentId);
    const unfinished = await right.result(0);
    expect(await certificatesFor(unfinished.enrolmentId)).toEqual([]);
    const pending = await learner.call('get', `/me/courses/${second.courseId}/certificate`);
    expect(pending.status).toBe(404);

    expect((await right.finish()).status).toBe(200);
    const sibling = await right.result(1);
    expect(await awardFor(learner, second.courseId, sibling.enrolmentId)).not.toBe(original);
    expect(await awardFor(learner, first.courseId, completed.enrolmentId)).toBe(original);
  },
);

it.each(['scorm', 'cmi5'] as const)(
  'revokes only the withdrawn %s course when its archived package shares bytes',
  async (kind) => {
    const libraryItemId = await uploadShared(kind);
    const withdrawn = await copyForCourse(libraryItemId);
    const retained = await copyForCourse(libraryItemId);
    const learner = await world.actor();
    const left = await playing(kind, withdrawn, learner);
    const right = await playing(kind, retained, learner);
    const archived = await world.author.call('post', `/library-items/${libraryItemId}/archive`);
    expect(archived.status).toBe(200);
    expect(LibraryItem.parse(archived.body)).toMatchObject({
      archivedAt: expect.any(String),
      usedInCourses: 2,
    });

    const bytes = await right.file();
    expect(bytes.status).toBe(200);
    expect(bytes.text).toContain(kind === 'scorm' ? '<body>Lesson</body>' : '<body>Ladders</body>');
    const shared = await left.file();
    expect(shared.status).toBe(200);
    expect(shared.text).toBe(bytes.text);
    const kept = await right.result(0);
    const previous = await left.result(0);
    expect(kept.enrolmentId).not.toBe(previous.enrolmentId);

    const admin = await world.actor(['admin']);
    const revoked = await admin.call(
      'delete',
      `/courses/${withdrawn.courseId}/enrolments/${learner.id}`,
    );
    expect(revoked.status).toBe(200);
    expect((await left.file()).status).toBe(404);
    expect((await left.finish()).status).toBe(403);
    expect(await stored.attempt(world.db, previous.id)).toMatchObject(previous);

    const same = await right.file();
    expect(same.status).toBe(200);
    expect(same.text).toBe(bytes.text);
    expect(await right.result(0)).toEqual(kept);
    expect((await right.finish()).status).toBe(200);
    const done = await right.result(1);
    expect(done).toMatchObject({
      id: kept.id,
      enrolmentId: kept.enrolmentId,
      completedAt: expect.any(Date),
    });
    const report = await admin.call('get', `/progress/courses/${retained.courseId}/learners`);
    expect(report.status).toBe(200);
    expect(report.body.items).toMatchObject([
      { userId: learner.id, completedAt: expect.any(String) },
    ]);
  },
);

async function sharedFiles(kind: Kind, libraryItemId: string) {
  const table = kind === 'scorm' ? schema.scormPackages : schema.cmi5Packages;
  const [source] = await world.db
    .select({ storagePrefix: table.storagePrefix })
    .from(table)
    .where(eq(table.libraryItemId, libraryItemId));
  const objectKeys = () =>
    [...world.store.objects.keys()].filter((key) => key.startsWith(source.storagePrefix));
  const sharedObjects = objectKeys();
  expect(sharedObjects.length).toBeGreaterThan(0);
  return { table, objectKeys, sharedObjects, prefix: source.storagePrefix };
}

async function purgeCourse(courseId: string) {
  const deletion = await trash(courseId);
  const path = `/deleted-courses/${courseId}?deletion=${deletion}`;
  expect((await world.author.call('delete', path)).status).toBe(200);
}

/** Both requests in each pair must settle before storage finishes deleting the unused files. */
async function sweepDuringPlayback(
  unused: string,
  left: Awaited<ReturnType<typeof playing>>,
  right: Awaited<ReturnType<typeof playing>>,
) {
  const { store, db } = world;
  const replies: PromiseSettledResult<{ status: number }>[] = [];
  const checking = {
    ...store,
    async deletePrefix(key: string) {
      if (key.includes(unused)) {
        replies.push(...(await Promise.allSettled([left.file(), right.file()])));
        replies.push(...(await Promise.allSettled([left.finish(), right.finish()])));
      }
      await store.deletePrefix(key);
    },
  };
  const sweep = await sweepPackages(db, checking, () => undefined);
  expect(sweep.failed).toBe(0);
  return replies.map((answer) =>
    answer.status === 'fulfilled' ? answer.value.status : 'rejected',
  );
}

it.each(['scorm', 'cmi5'] as const)(
  'finishes two shared %s lessons while cleanup removes an unrelated package',
  async (kind) => {
    const { author, db, store } = world;
    const source = await uploadShared(kind);
    const { table, prefix, objectKeys, sharedObjects } = await sharedFiles(kind, source);
    const learner = await world.actor();
    const left = await playing(kind, await copyForCourse(source), learner);
    const right = await playing(kind, await copyForCourse(source), learner);
    const first = await left.result(0);
    const second = await right.result(0);
    expect(first.id).not.toBe(second.id);
    expect(first.enrolmentId).not.toBe(second.enrolmentId);

    const spare = await copyForCourse(source);
    expect((await author.call('post', `/library-items/${source}/archive`)).status).toBe(200);
    await purgeCourse(spare.courseId);
    const queue = schema.packageLeftovers;
    const due = and(eq(queue.storagePrefix, prefix), lte(queue.removedAt, sql`now()`));
    expect(await db.$count(queue, due)).toBe(1);

    const unused = await newCourse(world);
    const zip = kind === 'scorm' ? packageZip() : cmi5Zip();
    expect((await author.upload(`/courses/${unused}/${kind}-package`, zip)).status).toBe(201);
    const orphan = () => [...store.objects.keys()].filter((key) => key.includes(unused));
    expect(orphan().length).toBeGreaterThan(0);
    await purgeCourse(unused);

    const statuses = await sweepDuringPlayback(unused, left, right);
    expect(orphan()).toEqual([]);
    expect(objectKeys()).toEqual(sharedObjects);
    expect(await db.$count(table, eq(table.storagePrefix, prefix))).toBe(3);
    expect(statuses).toEqual([200, 200, 200, 200]);
    expect(await left.result(1)).toMatchObject({ id: first.id, completedAt: expect.any(Date) });
    expect(await right.result(1)).toMatchObject({ id: second.id, completedAt: expect.any(Date) });
  },
);

it.each(['scorm', 'cmi5'] as const)(
  'plays a restored %s package after cleanup with only its archived library copy left',
  async (kind) => {
    const { author, db, store } = world;
    const libraryItemId = await uploadShared(kind);
    const path = `/library-items/${libraryItemId}`;
    const { courseId } = await copyForCourse(libraryItemId);
    const { table, objectKeys, sharedObjects, prefix } = await sharedFiles(kind, libraryItemId);
    const copies = () => db.$count(table, eq(table.storagePrefix, prefix));
    const archived = await author.call('post', `${path}/archive`);
    expect(archived.status).toBe(200);
    expect(archived.body).toMatchObject({ archivedAt: expect.any(String), usedInCourses: 1 });
    expect(await copies()).toBe(2);

    await purgeCourse(courseId);
    expect(await copies()).toBe(1);
    const queue = schema.packageLeftovers;
    const due = and(eq(queue.storagePrefix, prefix), lte(queue.removedAt, sql`now()`));
    expect(await db.$count(queue, due)).toBe(1);
    const sweep = await sweepPackages(db, store, () => undefined);
    expect(sweep.failed).toBe(0);
    expect(objectKeys()).toEqual(sharedObjects);

    const restored = await author.call('post', `${path}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ archivedAt: null, usedInCourses: 0 });
    const course = await copyForCourse(libraryItemId);
    expect(await copies()).toBe(2);
    const session = await playing(kind, course, await world.actor());
    expect((await session.file()).status).toBe(200);
    expect((await session.finish()).status).toBe(200);
    expect((await session.result(1)).completedAt).toBeInstanceOf(Date);
  },
);

it.each(['scorm', 'cmi5'] as const)(
  'keeps separate %s results through trash, restore and purge of a shared copy',
  async (kind) => {
    const libraryItemId = await uploadShared(kind);
    const first = await copyForCourse(libraryItemId);
    const second = await copyForCourse(libraryItemId);
    const unused = await copyForCourse(libraryItemId);
    const learner = await world.actor();
    const left = await playing(kind, first, learner);
    const right = await playing(kind, second, learner);
    expect((await left.finish()).status).toBe(200);
    const leftResult = await left.result(1);
    await right.result(0);
    const refused = await world.author.call('delete', `/courses/${first.courseId}`);
    expect(refused.status).toBe(409);
    expect(await left.result(1)).toEqual(leftResult);
    expect((await right.finish()).status).toBe(200);
    const rightResult = await right.result(1);
    expect(leftResult).toMatchObject({ completedAt: expect.any(Date) });
    expect(rightResult).toMatchObject({ completedAt: expect.any(Date) });
    expect(leftResult.id).not.toBe(rightResult.id);
    expect(leftResult.enrolmentId).not.toBe(rightResult.enrolmentId);

    const { table, objectKeys, sharedObjects } = await sharedFiles(kind, libraryItemId);
    const unusedCopies = () => world.db.$count(table, eq(table.courseId, unused.courseId));
    await trash(unused.courseId);
    expect(await unusedCopies()).toBe(1);
    expect(await left.result(1)).toEqual(leftResult);
    expect(await right.result(1)).toEqual(rightResult);
    const path = `/deleted-courses/${unused.courseId}`;
    const restored = await world.author.call('post', `${path}/restore`);
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ course: { id: unused.courseId, published: false } });
    expect(await unusedCopies()).toBe(1);
    expect(await left.result(1)).toEqual(leftResult);
    expect(await right.result(1)).toEqual(rightResult);

    const deletion = await trash(unused.courseId);
    const purged = await world.author.call('delete', `${path}?deletion=${deletion}`);
    expect(purged.status).toBe(200);
    expect(await unusedCopies()).toBe(0);
    expect(objectKeys()).toEqual(sharedObjects);
    expect(await left.result(1)).toEqual(leftResult);
    expect(await right.result(1)).toEqual(rightResult);
  },
);

async function versionFixture(libraryItemId: string) {
  const changed = await copyForCourse(libraryItemId);
  const sibling = await copyForCourse(libraryItemId);
  const learner = await world.actor();
  const newcomer = await world.actor();
  const { db, author, org } = world;
  for (const { courseId } of [changed, sibling]) {
    expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  }
  await db.insert(schema.enrolments).values([
    { organisationId: org, courseId: changed.courseId, userId: learner.id },
    { organisationId: org, courseId: changed.courseId, userId: newcomer.id },
    { organisationId: org, courseId: sibling.courseId, userId: learner.id },
  ]);
  return { changed, sibling, learner, newcomer };
}

it('keeps the cmi5 registration and bookmark when a shared lesson gets a new version', async () => {
  const { changed, sibling, learner, newcomer } = await versionFixture(await uploadShared('cmi5'));
  const first = await start(world, { ...changed, learner });
  expect((await first.post(first.says('initialized'))).status).toBe(200);
  const state = 'activities/state';
  const saved = await first.send('put', state, {
    query: first.state('bookmark'),
    body: { page: 2 },
  });
  expect(saved.status).toBe(204);

  const zip = cmi5Zip(courseXml({ url: 'revision.html' }), [
    { name: 'revision.html', data: '<html><body>Revised</body></html>' },
  ]);
  const path = `/courses/${changed.courseId}/items/${changed.itemId}/cmi5-package`;
  expect((await world.author.upload(path, zip)).status).toBe(201);

  const resumed = await start(world, { ...changed, learner });
  expect(resumed.opened.attemptId).toBe(first.opened.attemptId);
  expect(resumed.opened.named('registration')).toBe(first.opened.named('registration'));
  const bookmark = await resumed.send('get', state, { query: resumed.state('bookmark') });
  expect(bookmark.body).toEqual({ page: 2 });
  const fresh = await start(world, { ...changed, learner: newcomer });
  const other = await start(world, { ...sibling, learner });
  for (const [au, text] of [
    [resumed, 'Ladders'],
    [fresh, 'Revised'],
    [other, 'Ladders'],
  ] as const) {
    const file = await request(world.content).get(au.opened.url.pathname);
    expect(file.status).toBe(200);
    expect(file.text).toContain(`<body>${text}</body>`);
  }
  const ids = [resumed, fresh, other].map((au) => au.opened.named('registration'));
  expect(new Set(ids).size).toBe(3);
  const done = await resumed.post(
    resumed.says('initialized'),
    resumed.says('completed', COMPLETED),
  );
  expect(done.status).toBe(200);
  const result = (id: string) => stored.attempt(world.db, id);
  expect(await result(first.opened.attemptId)).toMatchObject({ completedAt: expect.any(Date) });
  for (const au of [fresh, other]) {
    expect(await result(au.opened.attemptId)).toMatchObject({ completedAt: null });
    expect((await au.send('get', state, { query: au.state('bookmark') })).status).toBe(404);
  }
});

it('replaces one shared SCORM lesson only for new attempts on that course', async () => {
  const zip = (data: string) => packageZip([{ name: 'version.txt', data }]);
  const libraryItemId = await uploadShared('scorm', zip('original'));
  const { changed, sibling, learner, newcomer } = await versionFixture(libraryItemId);
  const { db, author } = world;
  const { playing: first } = await openScorm(changed, learner);
  const bookmark = { 'cmi.core.lesson_location': 'page-4' };
  expect((await commit(world, first, 0, bookmark)).status).toBe(200);
  expect((await author.call('post', `/library-items/${libraryItemId}/archive`)).status).toBe(200);
  const path = `/courses/${changed.courseId}/items/${changed.itemId}/scorm-package`;
  const replaced = await author.upload(path, zip('replacement'));
  expect(replaced.status).toBe(201);
  expect(UploadedScormItem.parse(replaced.body).itemId).toBe(changed.itemId);

  const items = schema.courseItems;
  const link = (id: string) =>
    db.select({ libraryItemId: items.libraryItemId }).from(items).where(eq(items.id, id));
  expect(await link(changed.itemId)).toEqual([{ libraryItemId: null }]);
  expect(await link(sibling.itemId)).toEqual([{ libraryItemId }]);
  const resumed = await openScorm(changed, learner);
  expect(resumed.playing.attemptId).toBe(first.attemptId);
  expect(resumed.session.body).toMatchObject({ stored: { lessonLocation: 'page-4' } });
  const fresh = await openScorm(changed, newcomer);
  const other = await openScorm(sibling, learner);
  for (const [launch, version] of [
    [resumed, 'original'],
    [fresh, 'replacement'],
    [other, 'original'],
  ] as const) {
    const file = await request(world.content).get(`${launch.playing.path}f/version.txt`);
    expect(file.status).toBe(200);
    expect(file.text).toBe(version);
  }
  const done = { 'cmi.core.lesson_status': 'completed' };
  expect((await commit(world, resumed.playing, 0, done)).status).toBe(200);
  const result = (id: string) => stored.attempt(db, id);
  expect(await result(first.attemptId)).toMatchObject({ completedAt: expect.any(Date) });
  for (const launch of [fresh, other]) {
    expect(launch.session.body).toMatchObject({ stored: null });
    expect(await result(launch.playing.attemptId)).toMatchObject({ completedAt: null });
  }
});

async function replaceWithReading(courseId: string) {
  const path = `/courses/${courseId}/modules`;
  const { revision, modules } = CourseModules.parse((await world.author.call('get', path)).body);
  const [{ id, title }] = modules;
  const reading = {
    title: 'Follow-up reading',
    content: { kind: 'link', url: 'https://example.test/reading', completionRule: 'on_confirm' },
  };
  const saved = await world.author.call('put', path, {
    revision,
    wasPublished: true,
    modules: [{ id, title, items: [reading] }],
  });
  expect(saved.status).toBe(200);
  expect(CourseModules.parse(saved.body).modules[0].items).toMatchObject([
    { title: reading.title },
  ]);
}

async function orderedCourseWithBookmark() {
  const second = `<item identifier="item2" identifierref="res2"><title>Two</title>
    <adlcp:prerequisites type="aicc_script">item1</adlcp:prerequisites></item>`;
  const zip = packageZip([{ name: 'two.html', data: 'Two' }], manifest12('index.html', second));
  const libraryItemId = await uploadShared('scorm', zip);
  const lesson = await copyForCourse(libraryItemId);
  const learner = await world.actor();
  const live = await playing('scorm', lesson, learner);
  const opened = await openScorm(lesson, learner);
  const saved = await commit(world, opened.playing, 0, { 'cmi.core.lesson_location': 'page-8' });
  expect(saved.status).toBe(200);
  const attempt = await live.result(0);
  return { libraryItemId, lesson, learner, live, attempt };
}

async function removeForRestore(courseId: string) {
  const { author } = world;
  const modulesPath = `/courses/${courseId}/modules`;
  const read = async () => CourseModules.parse((await author.call('get', modulesPath)).body);
  const [module] = (await read()).modules;
  const [first, dependent] = module.items;
  await replaceWithReading(courseId);
  const { revision } = await read();
  const path = `/courses/${courseId}/removed-items`;
  const removed = RemovedItemList.parse((await author.call('get', path)).body);
  const restore = async (id: string) => {
    const item = removed.items.find((row) => row.id === id);
    if (!item) {
      throw new Error('Missing removed lesson');
    }
    const token = encodeURIComponent(item.removal);
    const saved = await author.call(
      'post',
      `${path}/${id}/restore?wasPublished=true&removal=${token}`,
    );
    expect(saved.status).toBe(200);
    return CourseModules.parse(saved.body);
  };
  return { first, dependent, moduleId: module.id, revision, restore, read };
}

it('resumes an ordered SCORM attempt after another author retries attachment during lesson restoration', async () => {
  const { libraryItemId, lesson, learner, live, attempt } = await orderedCourseWithBookmark();
  const { courseId } = lesson;
  const { first, dependent, moduleId, revision, restore, read } = await removeForRestore(courseId);
  const other = await world.actor(['author']);
  const retry = (reviewed: number) =>
    other.call('post', `/courses/${courseId}/modules/${moduleId}/library-package`, {
      libraryItemId,
      revision: reviewed,
      wasPublished: true,
    });
  const current = await restore(first.id);
  expect(current.revision).toBe(revision + 1);
  const stale = await retry(revision);
  expect(stale.status).toBe(409);
  expect(ErrorBody.parse(stale.body).error.code).toBe('modules_changed');
  const refused = await retry(current.revision);
  expect(refused.status).toBe(422);
  expect(ErrorBody.parse(refused.body).error.details).toMatchObject([
    { path: 'ordered_package_already_in_course' },
  ]);
  expect(await read()).toEqual(current);
  const final = await restore(dependent.id);
  expect(final.revision).toBe(revision + 2);
  expect(final.modules[0].items.slice(1).map(({ id }) => id)).toEqual([first.id, dependent.id]);
  const { courseItems, scormPackages } = schema;
  expect(await world.db.$count(courseItems, eq(courseItems.courseId, courseId))).toBe(3);
  expect(await world.db.$count(scormPackages, eq(scormPackages.courseId, courseId))).toBe(2);
  const launch = () => learner.call('post', `/me/courses/${courseId}/items/${dependent.id}/launch`);
  const locked = await launch();
  expect(locked.status).toBe(409);
  expect(ErrorBody.parse(locked.body).error.code).toBe('opens_after');
  const resumed = await openScorm(lesson, learner);
  expect(resumed.playing.attemptId).toBe(attempt.id);
  expect(resumed.session.body).toMatchObject({ stored: { lessonLocation: 'page-8' } });
  const done = await commit(world, resumed.playing, 0, { 'cmi.core.lesson_status': 'completed' });
  expect(done.status).toBe(200);
  expect(await live.result(1)).toMatchObject({ id: attempt.id, completedAt: expect.any(Date) });
  expect((await launch()).status).toBe(200);
});

it.each(['scorm', 'cmi5'] as const)(
  'resumes the same %s attempt after a shared lesson is removed from another live course',
  async (kind) => {
    const source = await uploadShared(kind);
    const changed = await copyForCourse(source);
    const retained = await copyForCourse(source);
    const learner = await world.actor();
    const left = await playing(kind, changed, learner);
    const right = await playing(kind, retained, learner);
    expect((await left.finish()).status).toBe(200);
    const completed = await left.result(1);
    const pending = await right.result(0);
    expect(pending.id).not.toBe(completed.id);

    await replaceWithReading(changed.courseId);
    const items = schema.courseItems;
    const link = (id: string) =>
      world.db
        .select({ removedAt: items.removedAt, libraryItemId: items.libraryItemId })
        .from(items)
        .where(eq(items.id, id));
    expect(await link(changed.itemId)).toMatchObject([{ removedAt: expect.any(Date) }]);
    expect(await link(retained.itemId)).toEqual([{ removedAt: null, libraryItemId: source }]);
    expect(await right.result(0)).toEqual(pending);
    const resumed = await beginEnrolled(kind, retained, learner);
    expect((await resumed.file()).status).toBe(200);
    expect((await resumed.finish()).status).toBe(200);
    expect(await right.result(1)).toMatchObject({
      id: pending.id,
      enrolmentId: pending.enrolmentId,
      completedAt: expect.any(Date),
    });
    expect(await stored.attempt(world.db, completed.id)).toMatchObject(completed);
  },
);

async function mixedSharedCourse(scormId: string, cmi5Id: string, publish = true) {
  const { courseId, itemId: scormItem } = await copyForCourse(scormId);
  const path = '/courses/' + courseId + '/modules';
  const draft = await world.author.call('get', path);
  expect(draft.status).toBe(200);
  const {
    revision,
    modules: [module],
  } = CourseModules.parse(draft.body);
  const actor = { organisationId: world.org, id: world.author.id, requestId: null };
  const added = await attachLibraryPackage(world.db, actor, {
    libraryItemId: cmi5Id,
    courseId,
    moduleId: module.id,
    revision,
    wasPublished: false,
  });
  if (added.status !== 'attached') {
    throw new Error('Could not attach shared cmi5');
  }
  if (publish) {
    expect((await world.author.call('post', '/courses/' + courseId + '/publish')).status).toBe(200);
  }
  return { courseId, scormItem, cmi5Item: added.itemIds[0] };
}

async function retireSiblings(
  offline: Awaited<ReturnType<typeof mixedSharedCourse>>,
  learner: Actor,
  unusedCourseId: string,
) {
  const authorPath = '/courses/' + offline.courseId;
  expect((await world.author.call('post', authorPath + '/unpublish')).status).toBe(200);
  expect((await world.author.call('delete', authorPath)).status).toBe(409);
  const refused = await learner.call(
    'post',
    '/me' + authorPath + '/items/' + offline.scormItem + '/launch',
  );
  expect(refused).toMatchObject({ status: 409, body: { error: { code: 'course_not_published' } } });
  const deletion = await trash(unusedCourseId);
  const purged = await world.author.call(
    'delete',
    '/deleted-courses/' + unusedCourseId + '?deletion=' + deletion,
  );
  expect(purged.status).toBe(200);
}

it('completes both shared formats for one learner after sibling courses go offline', async () => {
  const existing = new Set(world.store.objects.keys());
  const scorm = await uploadShared('scorm');
  const cmi5 = await uploadShared('cmi5');
  const sharedKeys = [...world.store.objects.keys()].filter((key) => !existing.has(key));
  expect(sharedKeys.length).toBeGreaterThan(0);
  const offline = await mixedSharedCourse(scorm, cmi5);
  const kept = await mixedSharedCourse(scorm, cmi5);
  const unused = await mixedSharedCourse(scorm, cmi5, false);
  const other = await begin('scorm', { courseId: offline.courseId, itemId: offline.scormItem });
  const player = await begin('scorm', { courseId: kept.courseId, itemId: kept.scormItem });
  const au = await beginEnrolled(
    'cmi5',
    { courseId: kept.courseId, itemId: kept.cmi5Item },
    player.learner,
  );
  await retireSiblings(offline, other.learner, unused.courseId);
  expect([...world.store.objects.keys()]).toEqual(expect.arrayContaining(sharedKeys));

  const path = '/me/courses/' + kept.courseId + '/outline';
  expect((await player.finish()).status).toBe(200);
  expect((await player.learner.call('get', path)).body).toMatchObject({
    state: 'in_progress',
    itemCounts: { completed: 1, total: 2 },
  });
  expect((await au.finish()).status).toBe(200);
  expect((await player.learner.call('get', path)).body).toMatchObject({
    state: 'completed',
    completedAt: expect.any(String),
    itemCounts: { completed: 2, total: 2 },
  });

  const enrolments = await world.db
    .select()
    .from(schema.enrolments)
    .where(eq(schema.enrolments.courseId, kept.courseId));
  expect(enrolments).toHaveLength(1);
  const [enrolment] = enrolments;
  expect(enrolment).toMatchObject({ userId: player.learner.id, completedAt: expect.any(Date) });
  const attempts = await world.db
    .select()
    .from(schema.attempts)
    .where(eq(schema.attempts.enrolmentId, enrolment.id));
  const items = attempts.filter(({ itemId }) => itemId !== null);
  expect(items).toHaveLength(2);
  expect(new Set(items.map(({ itemId }) => itemId))).toEqual(
    new Set([kept.scormItem, kept.cmi5Item]),
  );
  expect(items.every(({ completedAt }) => completedAt instanceof Date)).toBe(true);
});
