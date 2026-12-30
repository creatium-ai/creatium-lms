import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  ItemLaunchResponse,
  LibraryItem,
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
import { cmi5Zip, COMPLETED, start } from '../../cmi5/__tests__/cmi5-world.js';
import {
  commit,
  newCourse,
  openPlayerWorld,
  packageZip,
  sessionOf,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { registerLibraryPackageUploadRoute } from '../library-package-upload.js';

type Kind = 'scorm' | 'cmi5';
let world: PlayerWorld;
beforeAll(async () => {
  const real = POSTGRES_URL ? await openRealPostgres(POSTGRES_URL, 'library_playback') : undefined;
  const on = real && (real as unknown as OpenTestDb);
  world = await openPlayerWorld(undefined, undefined, { on });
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
  if (kind === 'cmi5') {
    const au = await start(world, { courseId, learner, itemId });
    expect((await au.post(au.says('initialized'))).status).toBe(200);
    return {
      learner,
      file: () => request(world.content).get(au.opened.url.pathname),
      finish: () => au.post(au.says('completed', COMPLETED)),
    };
  }
  const response = await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  expect(response.status).toBe(200);
  const { attempt, scorm } = ItemLaunchResponse.parse(response.body);
  const { hostname: host, pathname: path } = new URL(scorm?.playerUrl ?? '');
  const playing = { attemptId: attempt.attemptId, host, path, page: 0 };
  expect((await sessionOf(world, playing)).status).toBe(200);
  return {
    learner,
    file: () => request(world.content).get(`${path}f/index.html`),
    finish: () => commit(world, playing, 0, { 'cmi.core.lesson_status': 'completed' }),
  };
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

async function uploadShared(kind: Kind) {
  const { org, db, store } = world;
  const principal = await seedPrincipal(world, org, 'author');
  const { app } = testApp(
    (api) => registerLibraryPackageUploadRoute(api, () => db, store),
    signedInAs(principal),
  );
  const bytes = kind === 'scorm' ? packageZip() : cmi5Zip();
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

    const table = kind === 'scorm' ? schema.scormPackages : schema.cmi5Packages;
    const [source] = await world.db
      .select({ storagePrefix: table.storagePrefix })
      .from(table)
      .where(eq(table.libraryItemId, libraryItemId));
    const objectKeys = () =>
      [...world.store.objects.keys()].filter((key) => key.startsWith(source.storagePrefix));
    const sharedObjects = objectKeys();
    expect(sharedObjects.length).toBeGreaterThan(0);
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
