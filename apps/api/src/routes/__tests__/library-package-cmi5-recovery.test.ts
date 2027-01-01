import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  CourseModules,
  MyOutline,
  RemovedItemList,
  UploadedLibraryPackage,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openRealPostgres, seedModule, type OpenTestDb } from '@open-lms/db/testing';
import { POSTGRES_URL } from '../../__tests__/at-once.js';
import { cmi5Zip, COMPLETED, start, type Au } from '../../cmi5/__tests__/cmi5-world.js';
import {
  newCourse,
  openPlayerWorld,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';

let world: PlayerWorld;
beforeAll(async () => {
  const real = POSTGRES_URL ? await openRealPostgres(POSTGRES_URL, 'cmi5_recovery') : undefined;
  const on = real && (real as unknown as OpenTestDb);
  world = await openPlayerWorld(undefined, undefined, { on, libraryPackages: true });
});
afterAll(() => world.close());

async function sharedLesson() {
  const { author, db, org } = world;
  const upload = await author.upload(
    `/library-items/packages/cmi5?key=${crypto.randomUUID()}`,
    cmi5Zip(),
    undefined,
    'post',
  );
  expect(upload.status).toBe(201);
  const libraryItemId = UploadedLibraryPackage.parse(upload.body).id;
  const courseId = await newCourse(world);
  const { id } = await seedModule(db, { courseId, organisationId: org });
  const path = `/courses/${courseId}/modules`;
  const attach = async (revision: number, wasPublished: boolean) => {
    const added = await author.call('post', `${path}/${id}/library-package`, {
      libraryItemId,
      revision,
      wasPublished,
    });
    expect(added.status).toBe(200);
    return CourseModules.parse(added.body);
  };
  const original = await attach(0, false);
  const itemId = original.modules[0].items[0].id;
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const learner = await world.actor();
  await db.insert(schema.enrolments).values({ organisationId: org, courseId, userId: learner.id });
  return { courseId, learner, itemId, original, attach, path };
}

async function replaceAndRestore(course: Awaited<ReturnType<typeof sharedLesson>>) {
  const { author } = world;
  const { courseId, original, attach, path } = course;
  const { id, title } = original.modules[0];
  const save = async (revision: number, item: object) => {
    const saved = await author.call('put', path, {
      revision,
      wasPublished: true,
      modules: [{ id, title, items: [item] }],
    });
    expect(saved.status).toBe(200);
    return CourseModules.parse(saved.body);
  };
  // Keep one lesson while the published course has no package.
  const reading = await save(original.revision, {
    title: 'Reading',
    content: { kind: 'link', url: 'https://example.test/read', completionRule: 'on_confirm' },
  });
  const removedPath = `/courses/${courseId}/removed-items`;
  const removed = RemovedItemList.parse((await author.call('get', removedPath)).body);
  expect(removed.items).toMatchObject([{ id: course.itemId }]);
  const added = await attach(reading.revision, true);
  const copy = added.modules[0].items[1];
  await save(added.revision, { id: copy.id, title: copy.title });
  const token = encodeURIComponent(removed.items[0].removal);
  const restored = await author.call(
    'post',
    `${removedPath}/${course.itemId}/restore?wasPublished=true&removal=${token}`,
  );
  expect(restored.status).toBe(200);
  const { items } = CourseModules.parse(restored.body).modules[0];
  expect(items.map((item) => item.id)).toEqual([copy.id, course.itemId]);
  return copy.id;
}

async function bookmark(au: Au, page: number) {
  expect((await au.post(au.says('initialized'))).status).toBe(200);
  const saved = await au.send('put', 'activities/state', {
    query: au.state('bookmark'),
    body: { page },
  });
  expect(saved.status).toBe(204);
}

const read = (au: Au) => au.send('get', 'activities/state', { query: au.state('bookmark') });

it('keeps cmi5 bookmarks and completion retries separate for a restored lesson and its copy', async () => {
  const course = await sharedLesson();
  const { courseId, learner, itemId } = course;
  const original = await start(world, { courseId, learner, itemId });
  await bookmark(original, 2);
  const copyId = await replaceAndRestore(course);
  const copy = await start(world, { courseId, learner, itemId: copyId });
  expect(copy.opened.attemptId).not.toBe(original.opened.attemptId);
  expect(copy.opened.named('registration')).not.toBe(original.opened.named('registration'));
  expect((await read(copy)).status).toBe(404);
  await bookmark(copy, 5);

  const resumed = await start(world, { courseId, learner, itemId });
  expect(resumed.opened.attemptId).toBe(original.opened.attemptId);
  expect(resumed.opened.named('registration')).toBe(original.opened.named('registration'));
  expect((await read(resumed)).body).toEqual({ page: 2 });
  expect((await read(copy)).body).toEqual({ page: 5 });
  const progress = async () => {
    const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
    expect(outline.status).toBe(200);
    return MyOutline.parse(outline.body);
  };
  const done = copy.says('completed', COMPLETED);
  for (let send = 0; send < 2; send++) {
    const ack = await copy.post(done);
    expect(ack.status).toBe(200);
    expect(ack.body).toEqual([done.id]);
    expect(await progress()).toMatchObject({ itemCounts: { completed: 1, total: 2 } });
  }
  const { attempts, xapiStatements } = schema;
  expect(await world.db.$count(xapiStatements, eq(xapiStatements.id, done.id))).toBe(1);
  const finish = await resumed.post(
    resumed.says('initialized'),
    resumed.says('completed', COMPLETED),
  );
  expect(finish.status).toBe(200);
  expect(await progress()).toMatchObject({
    state: 'completed',
    itemCounts: { completed: 2, total: 2 },
  });
  for (const [id, au] of [
    [itemId, original],
    [copyId, copy],
  ] as const) {
    const rows = await world.db
      .select({ id: attempts.id, completedAt: attempts.completedAt })
      .from(attempts)
      .where(eq(attempts.itemId, id));
    expect(rows).toEqual([{ id: au.opened.attemptId, completedAt: expect.any(Date) }]);
  }
});
