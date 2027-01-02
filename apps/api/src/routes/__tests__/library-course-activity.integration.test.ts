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
import { ageSession, cmi5Zip, start, type Au } from '../../cmi5/__tests__/cmi5-world.js';
import {
  commit,
  newCourse,
  openPlayerWorld,
  packageZip,
  sessionOf,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { manifest2004 } from '../../scorm/package/__tests__/packages.js';

let world: PlayerWorld;
beforeAll(async () => {
  const real = POSTGRES_URL ? await openRealPostgres(POSTGRES_URL, 'library_activity') : undefined;
  const on = real && (real as unknown as OpenTestDb);
  world = await openPlayerWorld(undefined, undefined, { on, libraryPackages: true });
});
afterAll(() => world.close());

async function upload(kind: 'scorm' | 'cmi5', bytes: Buffer) {
  const path = `/library-items/packages/${kind}?key=${crypto.randomUUID()}`;
  const uploaded = await world.author.upload(path, bytes, undefined, 'post');
  expect(uploaded.status).toBe(201);
  return UploadedLibraryPackage.parse(uploaded.body).id;
}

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

async function openScorm({ courseId, itemId, learner }: Seat, seconds: number) {
  const path = `/me/courses/${courseId}/items/${itemId}/launch`;
  const { attempt, scorm } = ItemLaunchResponse.parse((await learner.call('post', path)).body);
  const url = new URL(scorm?.playerUrl ?? '');
  const played = { attemptId: attempt.attemptId, host: url.hostname, path: url.pathname, page: 0 };
  await startedAgo(world.db, played.attemptId, seconds + 1);
  const session = await sessionOf(world, played);
  expect(session.status).toBe(200);
  return { played, session };
}

async function finishScorm(seat: Seat, seconds: number) {
  const { played } = await openScorm(seat, seconds);
  const saved = await commit(world, played, 0, {
    'cmi.core.session_time': `00:00:${seconds}`,
    'cmi.core.lesson_status': 'completed',
  });
  expect(saved.status).toBe(200);
}

async function finishCmi5(seat: Seat, seconds: number) {
  await completeSession(await start(world, seat), seconds);
}

async function completeSession(au: Au, seconds: number) {
  expect((await au.post(au.says('initialized'))).status).toBe(200);
  await ageSession(world, au.opened, seconds + 1);
  const duration = `PT${seconds}S`;
  const done = au.says('completed', { completion: true, duration });
  expect((await au.post(done, au.says('terminated', { duration }))).status).toBe(200);
}

async function checkActivity(
  { courseId, itemId, learner, admin }: Seat,
  seconds: number | null,
  finished = seconds !== null,
) {
  const path = `/progress/courses/${courseId}/learners`;
  const report = CourseProgress.parse((await admin.call('get', path)).body);
  const attempt = seconds === null ? null : { timeSpentSeconds: seconds };
  expect(report.items).toMatchObject([
    { userId: learner.id, completedAt: finished ? expect.any(String) : null, attempt },
  ]);
  const csv = await admin.call('get', `${path}/export?status=all&fields=status,timeSpentSeconds`);
  expect(csv.status).toBe(200);
  const status = finished ? 'Finished' : 'In progress';
  expect(csv.text.trimEnd().split('\r\n').slice(1)).toEqual([
    seconds === null ? '"Not started",""' : `"${status}","${seconds}"`,
  ]);
  const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
  expect(MyOutline.parse(outline.body)).toMatchObject({
    itemCounts: { total: 1, completed: finished ? 1 : 0 },
    attempt,
    modules: [{ items: [{ id: itemId, attempt }] }],
  });
  const { attempts } = schema;
  const rows = await world.db.select().from(attempts).where(eq(attempts.itemId, itemId));
  expect(rows).toMatchObject(
    seconds === null
      ? []
      : [{ timeSpentSeconds: seconds, completedAt: finished ? expect.any(Date) : null }],
  );
  return report.items[0].completedAt;
}

it.each([
  { kind: 'scorm' as const, zip: () => packageZip(), finish: finishScorm },
  { kind: 'cmi5' as const, zip: () => cmi5Zip(), finish: finishCmi5 },
])(
  'keeps $kind activity separate across two courses after library archival',
  async ({ kind, zip, finish }) => {
    const id = await upload(kind, zip());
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

it('credits an interrupted cmi5 session on relaunch without changing the other course', async () => {
  const id = await upload('cmi5', cmi5Zip());
  const learner = await world.actor();
  const admin = await world.actor(['admin']);
  const left = await enrol(admin, learner, id);
  const right = await enrol(admin, learner, id);
  const first = await start(world, left);
  expect((await first.post(first.says('initialized'))).status).toBe(200);
  await checkActivity(left, 0, false);
  await checkActivity(right, null);

  expect((await world.author.call('post', `/library-items/${id}/archive`)).status).toBe(200);
  await finishCmi5(right, 37);
  const completedAt = await checkActivity(right, 37);

  // An interrupted session ends at its last statement, not when the learner returns.
  await ageSession(world, first.opened, 12);
  const resumed = await start(world, left);
  expect(resumed.opened.attemptId).toBe(first.opened.attemptId);
  expect(resumed.opened.named('registration')).toBe(first.opened.named('registration'));
  expect(resumed.opened.launchId).not.toBe(first.opened.launchId);
  expect(resumed.opened.attempt.timeSpentSeconds).toBe(12);
  await checkActivity(left, 12, false);
  expect(await checkActivity(right, 37)).toBe(completedAt);

  await completeSession(resumed, 19);
  await checkActivity(left, 31);
  expect(await checkActivity(right, 37)).toBe(completedAt);
});

it('counts a failed and resumed SCORM 2004 lesson once across reports and a repeated finish', async () => {
  const id = await upload('scorm', packageZip([], manifest2004()));
  const seat = await enrol(await world.actor(['admin']), await world.actor(), id);
  const first = await openScorm(seat, 11);
  const suspended = {
    'cmi.progress_measure': '0.35',
    'cmi.completion_status': 'incomplete',
    'cmi.success_status': 'failed',
    'cmi.location': 'page-4',
    'cmi.session_time': 'PT11S',
    'cmi.exit': 'suspend',
  };
  expect((await commit(world, first.played, 0, suspended, 'finish')).status).toBe(200);
  await checkActivity(seat, 11, false);

  const { played, session } = await openScorm(seat, 30);
  expect(played.attemptId).toBe(first.played.attemptId);
  expect(session.body).toMatchObject({ stored: { location: 'page-4' } });
  await checkActivity(seat, 11, false);

  // The manifest marks the lesson complete at 90% progress.
  const passed = {
    'cmi.progress_measure': '0.95',
    'cmi.completion_status': 'completed',
    'cmi.success_status': 'passed',
    'cmi.session_time': 'PT19S',
    'cmi.exit': 'normal',
  };
  const finish = () => commit(world, played, 0, passed, 'finish');
  expect((await finish()).status).toBe(200);
  const completedAt = await checkActivity(seat, 30);
  expect((await finish()).status).toBe(200);
  expect(await checkActivity(seat, 30)).toBe(completedAt);
});
