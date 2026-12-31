import request from 'supertest';
import { and, inArray, isNotNull } from 'drizzle-orm';
import { afterEach, expect, it, vi } from 'vitest';
import { ItemLaunchResponse, MyOutline } from '@open-lms/contracts';
import { countMovedRows, finishMoveIn, schema, startMoveIn } from '@open-lms/db';
import { type OpenTestDb } from '@open-lms/db/testing';
import { Readable } from 'node:stream';
import { loggedApp } from '../../__tests__/logged-app.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { openedOf, startOn, COMPLETED, TIMED } from '../../cmi5/__tests__/cmi5-world.js';
import { commit, sessionOf, SETTINGS } from '../../scorm/__tests__/player-world.js';
import { createContentApp } from '../../scorm/content/app.js';
import { memoryMediaStore, type MemoryMediaStore } from '../../storage/memory-multipart.js';
import { copyFiles } from '../copy-files.js';
import { copyRows, firstRows } from '../copy-rows.js';
import { oldLms } from '../old-lms.js';
import { bodyOf, PAGE, seedPackageCourse } from './package-course.js';
import type { PackageCourse, PackageLesson } from './package-course.js';
import { PART, ROLE, twoLmses, type TwoLmses } from './two-lmses.js';

const { attempts, libraryItems } = schema;

let lmses: TwoLmses | undefined;
afterEach(async () => {
  await lmses?.close();
  lmses = undefined;
  vi.unstubAllEnvs();
});

function site({ db }: OpenTestDb, store: MemoryMediaStore, learner: PackageCourse['learner']) {
  const scorm = { store, settings: SETTINGS };
  const api = loggedApp({ db, authenticate: signedInAs(learner), scorm }).app;
  const content = createContentApp({
    ...scorm,
    db,
    player: { path: '/test-player.js', source: '' },
    log: () => {},
  });
  return { api: request(api), content };
}

/** Opens a lesson as the learner, down to the page inside the package. */
async function play(target: ReturnType<typeof site>, courseId: string, lesson: PackageLesson) {
  const response = await target.api
    .post(`/me/courses/${courseId}/items/${lesson.itemId}/launch`)
    .expect(200);
  const result = ItemLaunchResponse.parse(response.body);
  const { attemptId } = result.attempt;
  if (lesson.kind === 'cmi5') {
    const opened = openedOf(result);
    await request(target.content).get(opened.url.pathname).expect(200, bodyOf(lesson.kind));
    const au = await startOn(target, opened);
    await au.post(au.says('initialized')).expect(200);
    return {
      attemptId,
      finish: () => au.post(au.says('completed', COMPLETED)),
      leave: () => au.post(au.says('terminated', TIMED)),
    };
  }
  const url = new URL(result.scorm?.playerUrl ?? '');
  const played = { attemptId, host: url.hostname, path: url.pathname, page: 0 };
  expect((await sessionOf(target, played)).status).toBe(200);
  await request(target.content).get(`${url.pathname}f/${PAGE}`).expect(200, bodyOf(lesson.kind));
  return {
    attemptId,
    finish: () =>
      commit(target, played, 0, {
        'cmi.core.lesson_status': 'completed',
        'cmi.core.score.raw': '90',
      }),
  };
}

/** The whole move, as the new LMS does it: the rows, the files, and the count at the end. */
async function move(lmses: TwoLmses, store: MemoryMediaStore, signal: AbortSignal) {
  const { from, to, id, key, adminId } = lmses;
  const old = oldLms(lmses.origin, { allowThisMachine: true }, signal);
  await old.pause(key);
  const { rows } = await old.rows(key, 'organisations', null);
  expect(await startMoveIn(to.db, { adminId, company: rows[0] })).toBe('started');
  const reached = async () => {};
  const copy = {
    db: to.db,
    old,
    key,
    organisationId: id,
    patience: { signal, firstWaitMs: 1, onWait: () => {} },
    reached,
  };
  await copyRows(copy, firstRows());
  await copyFiles({ ...copy, store, partBytes: PART }, null);
  const counts = await countMovedRows(from.db, id);
  expect(await finishMoveIn(to.db, { adminId, organisationId: id, role: ROLE, counts })).toEqual({
    status: 'finished',
  });
}

/** What the LMS keeps of these attempts. */
async function progress(source: OpenTestDb, ids: string[]) {
  const rows = await source.db
    .select({
      id: attempts.id,
      enrolmentId: attempts.enrolmentId,
      itemId: attempts.itemId,
      completedAt: attempts.completedAt,
      progress: attempts.progress,
    })
    .from(attempts)
    .where(inArray(attempts.id, ids));
  return ids.map((id) => {
    const row = rows.find((one) => one.id === id);
    if (!row) {
      throw new Error('an attempt is missing');
    }
    return row;
  });
}

/** The two lessons in one LMS, as the learner has them. */
function learning(source: OpenTestDb, store: MemoryMediaStore, course: PackageCourse) {
  const at = site(source, store, course.learner);
  return {
    open: () => Promise.all(course.lessons.map((lesson) => play(at, course.courseId, lesson))),
    outline: async () => {
      const res = await at.api.get(`/me/courses/${course.courseId}/outline`).expect(200);
      return MyOutline.parse(res.body);
    },
  };
}

/** The old LMS with real pages in both packages, instead of the filler of the other tests. */
async function oldLmsWithPackages() {
  const seeded = Promise.withResolvers<PackageCourse>();
  const world = await twoLmses({
    prepareSource: async (source, id) => seeded.resolve(await seedPackageCourse(source, id)),
  });
  lmses = world;
  const course = await seeded.promise;
  for (const { key, kind } of course.lessons) {
    expect(world.files.filter((file) => file.key === key)).toHaveLength(1);
    const page = Buffer.from(bodyOf(kind));
    await world.oldStore.delete(key);
    const about = { length: page.length, contentType: 'text/html' };
    await world.oldStore.put(key, Readable.from([page]), about);
  }
  return { world, course };
}

const archivedIn = ({ db }: OpenTestDb, { lessons }: PackageCourse) =>
  db.$count(
    libraryItems,
    and(
      isNotNull(libraryItems.archivedAt),
      inArray(
        libraryItems.id,
        lessons.map(({ holderId }) => holderId),
      ),
    ),
  );

it('plays packages from the library after a move, and goes on where the learner was', async () => {
  vi.stubEnv('MOVE_OUT', 'true');
  const { world, course } = await oldLmsWithPackages();
  const { from, to, oldStore } = world;

  const [scorm, au] = await learning(from, oldStore, course).open();
  await scorm.finish().expect(200);
  await au.leave?.().expect(200);
  const ids = [scorm.attemptId, au.attemptId];
  const before = await progress(from, ids);
  expect(before.map(({ completedAt }) => completedAt !== null)).toEqual([true, false]);

  const store = memoryMediaStore();
  await move(world, store, new AbortController().signal);
  expect(store.keys()).toEqual(expect.arrayContaining(course.lessons.map(({ key }) => key)));
  expect(await progress(to, ids)).toEqual(before);
  expect(await archivedIn(to, course)).toBe(2);

  const moved = learning(to, store, course);
  expect((await moved.outline()).itemCounts).toEqual({ total: 2, completed: 1 });
  const again = await moved.open();
  expect(again.map(({ attemptId }) => attemptId)).toEqual(ids);
  await again[1].finish().expect(200);

  expect(await moved.outline()).toMatchObject({
    completedAt: expect.any(String),
    itemCounts: { total: 2, completed: 2 },
  });
  const [first, second] = await progress(to, ids);
  expect(first).toEqual(before[0]);
  expect(second.completedAt).toBeInstanceOf(Date);
}, 60_000);
