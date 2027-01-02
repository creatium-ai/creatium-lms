import {
  ItemLaunchResponse,
  MyCourse,
  MyOutline,
  UploadedScormItem,
  UploadedLibraryPackage,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedModule } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { cmi5Zip, COMPLETED, start } from '../../cmi5/__tests__/cmi5-world.js';
import { silentLog } from '../../http/request-context.js';
import {
  commit,
  packageZip,
  sessionOf,
  SETTINGS,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { createContentApp } from '../../scorm/content/app.js';
import { loadPlayerScript } from '../../scorm/content/player-script.js';
import { type CourseWorld, EMPTY, openCourseWorld, twoLessons } from './course-world.js';
import { checkCopyCleanup } from './imported-copy-cleanup.js';

let w: CourseWorld;
let author: Actor;
let receivingAdmin: Actor;
let player: Pick<PlayerWorld, 'content'>;

beforeAll(async () => {
  w = await openCourseWorld({ libraryPackages: true });
  author = await w.actor(['author']);
  receivingAdmin = await w.actor(['admin'], w.otherOrg);
  const content = createContentApp({
    db: w.db,
    store: w.media,
    settings: SETTINGS,
    player: await loadPlayerScript(),
    log: silentLog,
  });
  player = { content };
});
afterAll(() => w.close());

async function publishInAnotherCompany(source: string) {
  const archive = await w.download(author, source);
  const { course } = await w.bringIn(receivingAdmin, archive);
  const { id: courseId } = course;
  expect(await w.download(receivingAdmin, courseId)).toEqual(archive);
  expect((await receivingAdmin.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const learner = await w.actor([], w.otherOrg);
  const enrolled = await receivingAdmin.call(
    'put',
    `/courses/${courseId}/enrolments/${learner.id}`,
  );
  expect(enrolled.status).toBe(200);
  return { courseId, learner, archive };
}

it('launches the imported second SCO and completes only that lesson', async () => {
  const source = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId: source }, 0, 'Practice');
  const upload = `/courses/${source}/modules/${module.id}/scorm-package`;
  const added = await author.upload(upload, twoLessons(), 'application/zip', 'post');
  expect(added.status).toBe(201);
  const { itemIds } = UploadedScormItem.parse(added.body);
  expect(itemIds).toHaveLength(2);

  const { courseId, learner } = await publishInAnotherCompany(source);
  const outlinePath = `/me/courses/${courseId}/outline`;
  const before = MyOutline.parse((await learner.call('get', outlinePath)).body);
  const [first, second] = before.modules.flatMap(({ items }) => items);
  expect(itemIds).not.toContain(first.id);
  expect(itemIds).not.toContain(second.id);

  const launched = await learner.call('post', `/me/courses/${courseId}/items/${second.id}/launch`);
  expect(launched.status).toBe(200);
  const { attempt, scorm } = ItemLaunchResponse.parse(launched.body);
  const { pathname: path, host } = new URL(scorm?.playerUrl ?? '');
  const played = { attemptId: attempt.attemptId, path, host, page: 0 };
  const session = await sessionOf(player, played);
  expect(session.status).toBe(200);
  expect(JSON.stringify(session.body)).toContain('two.html');
  const asset = await request(player.content).get(`${path}f/two.html`).set('host', host);
  expect([asset.status, asset.text]).toEqual([200, '<p>Two</p>']);
  const result = await commit(player, played, 0, { 'cmi.core.lesson_status': 'completed' });
  expect(result.status).toBe(200);

  const after = MyOutline.parse((await learner.call('get', outlinePath)).body);
  expect(after.itemCounts).toEqual({ total: 2, completed: 1 });
  expect(after.modules.flatMap(({ items }) => items)).toMatchObject([
    { id: first.id, state: 'not_started' },
    { id: second.id, state: 'completed' },
  ]);
});

it('completes an imported cmi5 course through xAPI and keeps the source private', async () => {
  const source = await seedCourse(w.db, w.org, EMPTY);
  const uploaded = await author.upload(`/courses/${source}/cmi5-package`, cmi5Zip());
  expect(uploaded.status).toBe(201);

  const seat = await publishInAnotherCompany(source);
  const au = await start(player, seat);
  const shown = await request(player.content).get(au.opened.url.pathname);
  expect(shown.status).toBe(200);
  expect(shown.text).toContain('Ladders');
  expect((await au.post(au.says('initialized'), au.says('completed', COMPLETED))).status).toBe(200);

  const { learner, courseId } = seat;
  const progress = MyCourse.parse((await learner.call('get', `/me/courses/${courseId}`)).body);
  expect(progress).toMatchObject({ state: 'completed', attempt: { progress: 1 } });
  expect(progress.completedAt).not.toBeNull();
  expect((await learner.call('post', `/me/courses/${source}/launch`)).status).toBe(404);
});

type Kind = 'scorm' | 'cmi5';

async function attachTwice(kind: Kind) {
  const path = `/library-items/packages/${kind}?key=${crypto.randomUUID()}`;
  const uploaded = await author.upload(
    path,
    kind === 'scorm' ? packageZip() : cmi5Zip(),
    undefined,
    'post',
  );
  expect(uploaded.status).toBe(201);
  const { id: libraryItemId } = UploadedLibraryPackage.parse(uploaded.body);
  const source = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId: source });
  const attach = `/courses/${source}/modules/${module.id}/library-package`;
  for (const revision of [0, 1]) {
    const body = { libraryItemId, revision, wasPublished: false };
    expect((await author.call('post', attach, body)).status).toBe(200);
  }
  return { source, libraryItemId };
}

async function completeSecond(
  kind: Kind,
  seat: { courseId: string; learner: Actor },
  itemId: string,
) {
  if (kind === 'cmi5') {
    const au = await start(player, { ...seat, itemId });
    expect((await au.post(au.says('initialized'), au.says('completed', COMPLETED))).status).toBe(
      200,
    );
    return;
  }
  const launch = await seat.learner.call(
    'post',
    `/me/courses/${seat.courseId}/items/${itemId}/launch`,
  );
  const { attempt, scorm } = ItemLaunchResponse.parse(launch.body);
  const { pathname: path, host } = new URL(scorm?.playerUrl ?? '');
  const played = { attemptId: attempt.attemptId, path, host, page: 0 };
  expect((await sessionOf(player, played)).status).toBe(200);
  expect((await commit(player, played, 0, { 'cmi.core.lesson_status': 'completed' })).status).toBe(
    200,
  );
}

it.each(['scorm', 'cmi5'] as const)(
  'imports two uses of one %s library package as independent lessons',
  async (kind) => {
    const { source, libraryItemId } = await attachTwice(kind);
    const packages = kind === 'scorm' ? schema.scormPackages : schema.cmi5Packages;
    const holder = () =>
      w.db.select().from(packages).where(eq(packages.libraryItemId, libraryItemId));
    const original = await holder();
    expect(original).toHaveLength(1);
    const seat = await publishInAnotherCompany(source);
    expect(await holder()).toEqual(original);
    const library = schema.libraryItems;
    expect(await w.db.select().from(library).where(eq(library.organisationId, w.otherOrg))).toEqual(
      [],
    );
    const copies = await w.db.select().from(packages).where(eq(packages.courseId, seat.courseId));
    expect(copies).toHaveLength(2);
    expect(new Set(copies.map((row) => row.storagePrefix))).toEqual(
      new Set([copies[0].storagePrefix]),
    );
    expect(copies[0].storagePrefix).not.toBe(original[0].storagePrefix);
    const outline = async () =>
      MyOutline.parse(
        (await seat.learner.call('get', `/me/courses/${seat.courseId}/outline`)).body,
      );
    const [first, second] = (await outline()).modules.flatMap(({ items }) => items);
    expect(new Set(copies.map((row) => row.itemId))).toEqual(new Set([first.id, second.id]));
    await completeSecond(kind, seat, second.id);
    const progress = [
      { id: first.id, state: 'not_started' },
      { id: second.id, state: 'completed' },
    ];
    expect((await outline()).modules.flatMap(({ items }) => items)).toMatchObject(progress);
    await checkCopyCleanup(w, receivingAdmin, {
      kind,
      archive: seat.archive,
      courseId: seat.courseId,
      sourcePrefix: original[0].storagePrefix,
      activePrefix: copies[0].storagePrefix,
    });
    expect(await holder()).toEqual(original);
    expect(await w.download(author, source)).toEqual(seat.archive);
    expect(await w.download(receivingAdmin, seat.courseId)).toEqual(seat.archive);
    expect((await outline()).modules.flatMap(({ items }) => items)).toMatchObject(progress);
  },
);
