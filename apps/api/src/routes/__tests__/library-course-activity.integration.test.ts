import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  CourseModules,
  CourseProgress,
  ItemLaunchResponse,
  MyOutline,
  UploadedLibraryPackage,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openRealPostgres, seedModule, startedAgo, type OpenTestDb } from '@open-lms/db/testing';
import { POSTGRES_URL } from '../../__tests__/at-once.js';
import { type Actor } from '../../__tests__/world.js';
import { ageSession, cmi5Zip, start } from '../../cmi5/__tests__/cmi5-world.js';
import {
  commit,
  newCourse,
  openPlayerWorld,
  packageZip,
  sessionOf,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';

let world: PlayerWorld;
beforeAll(async () => {
  const real = POSTGRES_URL ? await openRealPostgres(POSTGRES_URL, 'library_activity') : undefined;
  const on = real && (real as unknown as OpenTestDb);
  world = await openPlayerWorld(undefined, undefined, { on, libraryPackages: true });
});
afterAll(() => world.close());

async function enrol(admin: Actor, learner: Actor, libraryItemId: string) {
  const { author, db, org } = world;
  const courseId = await newCourse(world);
  const module = await seedModule(db, { courseId, organisationId: org });
  const path = `/courses/${courseId}`;
  const added = await author.call('post', `${path}/modules/${module.id}/library-package`, {
    libraryItemId,
    revision: 0,
    wasPublished: false,
  });
  expect(added.status).toBe(200);
  const [{ items }] = CourseModules.parse(added.body).modules;
  expect((await author.call('post', `${path}/publish`)).status).toBe(200);
  expect((await admin.call('put', `${path}/enrolments/${learner.id}`)).status).toBe(200);
  return { courseId, itemId: items[0].id, learner, admin };
}

type Seat = Awaited<ReturnType<typeof enrol>>;

async function finishScorm({ courseId, itemId, learner }: Seat, seconds: number) {
  const path = `/me/courses/${courseId}/items/${itemId}/launch`;
  const { attempt, scorm } = ItemLaunchResponse.parse((await learner.call('post', path)).body);
  const url = new URL(scorm?.playerUrl ?? '');
  const played = { attemptId: attempt.attemptId, host: url.hostname, path: url.pathname, page: 0 };
  await startedAgo(world.db, played.attemptId, seconds + 1);
  expect((await sessionOf(world, played)).status).toBe(200);
  const saved = await commit(world, played, 0, {
    'cmi.core.session_time': `00:00:${seconds}`,
    'cmi.core.lesson_status': 'completed',
  });
  expect(saved.status).toBe(200);
}

async function finishCmi5(seat: Seat, seconds: number) {
  const au = await start(world, seat);
  expect((await au.post(au.says('initialized'))).status).toBe(200);
  await ageSession(world, au.opened, seconds + 1);
  const duration = `PT${seconds}S`;
  const done = au.says('completed', { completion: true, duration });
  expect((await au.post(done, au.says('terminated', { duration }))).status).toBe(200);
}

async function checkActivity({ courseId, itemId, learner, admin }: Seat, seconds: number | null) {
  const path = `/progress/courses/${courseId}/learners`;
  const report = CourseProgress.parse((await admin.call('get', path)).body);
  const attempt = seconds === null ? null : { timeSpentSeconds: seconds };
  expect(report.items).toMatchObject([
    { userId: learner.id, completedAt: seconds === null ? null : expect.any(String), attempt },
  ]);
  const csv = await admin.call('get', `${path}/export?status=all&fields=status,timeSpentSeconds`);
  expect(csv.status).toBe(200);
  expect(csv.text.trimEnd().split('\r\n').slice(1)).toEqual([
    seconds === null ? '"Not started",""' : `"Finished","${seconds}"`,
  ]);
  const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
  expect(MyOutline.parse(outline.body)).toMatchObject({
    itemCounts: { total: 1, completed: seconds === null ? 0 : 1 },
    attempt,
    modules: [{ items: [{ id: itemId, attempt }] }],
  });
  const { attempts } = schema;
  const rows = await world.db.select().from(attempts).where(eq(attempts.itemId, itemId));
  expect(rows).toMatchObject(
    seconds === null ? [] : [{ timeSpentSeconds: seconds, completedAt: expect.any(Date) }],
  );
}

it.each([
  { kind: 'scorm', zip: () => packageZip(), finish: finishScorm },
  { kind: 'cmi5', zip: () => cmi5Zip(), finish: finishCmi5 },
])(
  'keeps $kind activity separate across two courses after library archival',
  async ({ kind, zip, finish }) => {
    const path = `/library-items/packages/${kind}?key=${crypto.randomUUID()}`;
    const uploaded = await world.author.upload(path, zip(), undefined, 'post');
    expect(uploaded.status).toBe(201);
    const { id } = UploadedLibraryPackage.parse(uploaded.body);
    const learner = await world.actor();
    const admin = await world.actor(['admin']);
    const left = await enrol(admin, learner, id);
    const right = await enrol(admin, learner, id);
    await finish(left, 17);
    await checkActivity(left, 17);
    await checkActivity(right, null);
    expect((await world.author.call('post', `/library-items/${id}/archive`)).status).toBe(200);
    await finish(right, 31);
    await checkActivity(right, 31);
    await checkActivity(left, 17);
  },
);
