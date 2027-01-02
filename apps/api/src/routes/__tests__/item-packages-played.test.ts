import { and, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseModules,
  CourseProgress,
  Gradebook,
  ItemLaunchResponse,
  MyCourse,
  MyCourseGrades,
  MyOutline,
  UploadedCmi5Item,
  UploadedScormItem,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  ASSIGNMENT_ITEM,
  COACH_ITEM,
  collectionItem,
  expiresIn,
  FILE_ITEM,
  giveCertificates,
  PAGE_ITEM,
  openRealPostgres,
  questionsItem,
  ROLEPLAY_ITEM,
  seedCourse,
  seedItem,
  pollItem,
  pollOf,
  seedLessonFile,
  seedModule,
  seedPage,
  SESSION_ITEM,
  type OpenTestDb,
  VIDEO_ITEM,
} from '@open-lms/db/testing';
import { meetAt, POSTGRES_URL, statusesOf } from '../../__tests__/at-once.js';
import { type Actor } from '../../__tests__/world.js';
import {
  ageSession,
  cmi5Zip,
  COMPLETED,
  courseXml,
  PASSED,
  start,
} from '../../cmi5/__tests__/cmi5-world.js';
import {
  commit,
  openPlayerWorld,
  packageZip,
  type PlayerWorld,
  sessionOf,
} from '../../scorm/__tests__/player-world.js';

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

/** A published course of a SCORM item and a cmi5 item, with one learner in it. */
async function packagedCourse(world = w, archive = cmi5Zip()) {
  const created = await world.author.call('post', '/courses', { title: 'Safety' });
  const { id: courseId } = created.body as { id: string };
  const modules = [{ title: 'Practice', items: [] }];
  const saved = await world.author.call('put', `/courses/${courseId}/modules`, {
    revision: 0,
    modules,
  });
  const [{ id: moduleId }] = CourseModules.parse(saved.body).modules;
  const add = (kind: string, zip: Buffer) =>
    world.author.upload(
      `/courses/${courseId}/modules/${moduleId}/${kind}-package`,
      zip,
      undefined,
      'post',
    );
  const scorm = UploadedScormItem.parse((await add('scorm', packageZip())).body);
  const cmi5 = UploadedCmi5Item.parse((await add('cmi5', archive)).body);
  await world.author.call('post', `/courses/${courseId}/publish`);
  const learner = await world.actor();
  const [{ id: enrolmentId }] = await world.db
    .insert(schema.enrolments)
    .values({ organisationId: world.org, userId: learner.id, courseId })
    .returning({ id: schema.enrolments.id });
  return { courseId, enrolmentId, learner, scormItem: scorm.itemId, cmi5Item: cmi5.itemId };
}

const launch = async (learner: Actor, courseId: string, itemId: string) =>
  ItemLaunchResponse.parse(
    (await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`)).body,
  );

describe('a learner in a course with packages as items', () => {
  it('opens each with what its own kind needs', async () => {
    const { courseId, learner, scormItem, cmi5Item } = await packagedCourse();
    const scorm = await launch(learner, courseId, scormItem);
    expect(scorm).toMatchObject({
      item: { id: scormItem },
      content: { kind: 'scorm' },
      scorm: { scormVersion: '1.2' },
      cmi5: null,
    });
    const cmi5 = await launch(learner, courseId, cmi5Item);
    expect(cmi5).toMatchObject({ item: { id: cmi5Item }, content: { kind: 'cmi5' }, scorm: null });
    expect(cmi5.cmi5?.launchUrl).toContain('/cmi5/play/');
  });

  it('is half way once the SCORM one has reported that it is done', async () => {
    const { courseId, learner, scormItem } = await packagedCourse();
    const launched = await launch(learner, courseId, scormItem);
    const { pathname: path, hostname: host } = new URL(launched.scorm?.playerUrl ?? '');
    const played = { attemptId: launched.attempt.attemptId, path, host, page: 0 };
    expect((await sessionOf(w, played)).status).toBe(200);
    const values = { 'cmi.core.lesson_status': 'completed' };
    expect((await commit(w, played, 0, values)).status).toBe(200);

    const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
    expect(outline.body).toMatchObject({
      itemCounts: { total: 2, completed: 1 },
      modules: [{ items: [{ id: scormItem, state: 'completed' }, { state: 'not_started' }] }],
    });
  });

  it('adds the time from two terminated cmi5 sessions to the same lesson attempt', async () => {
    const { courseId, learner, cmi5Item, scormItem } = await packagedCourse();
    const seat = { courseId, learner, itemId: cmi5Item };
    const outline = async () =>
      MyOutline.parse((await learner.call('get', `/me/courses/${courseId}/outline`)).body);
    const first = await start(w, seat);
    const { attemptId } = first.opened;
    // Model elapsed wall time so the attempt can credit both reported durations immediately.
    await w.db
      .update(schema.attempts)
      .set({ startedAt: sql`now() - interval '1 minute'` })
      .where(eq(schema.attempts.id, attemptId));
    const firstStart = first.says('initialized');
    const firstEnd = first.says('terminated', { duration: 'PT10S' });
    expect((await first.post(firstStart, firstEnd)).status).toBe(200);
    const before = (await outline()).modules[0].items.find(({ id }) => id === cmi5Item);
    expect(before).toMatchObject({ state: 'in_progress', attempt: { timeSpentSeconds: 10 } });

    const second = await start(w, seat);
    expect(second.opened.launchId).not.toBe(first.opened.launchId);
    expect(second.opened.attemptId).toBe(attemptId);
    expect(second.opened.named('registration')).toBe(first.opened.named('registration'));
    const secondStart = second.says('initialized');
    const completed = second.says('completed', COMPLETED);
    const secondEnd = second.says('terminated', { duration: 'PT12S' });
    expect((await second.post(secondStart, completed, secondEnd)).status).toBe(200);
    expect(await outline()).toMatchObject({
      itemCounts: { total: 2, completed: 1 },
      modules: [
        {
          items: [
            { id: scormItem, state: 'not_started' },
            { id: cmi5Item, state: 'completed', attempt: { timeSpentSeconds: 22 } },
          ],
        },
      ],
    });
    const [stored] = await w.db
      .select()
      .from(schema.attempts)
      .where(eq(schema.attempts.id, attemptId));
    expect(stored.timeSpentSeconds).toBe(22);
  });
});

async function nativePlayerWorld(name: string) {
  const real = await openRealPostgres(POSTGRES_URL ?? '', name);
  const on = { db: real.db as unknown as OpenTestDb['db'], close: real.close };
  const world = await openPlayerWorld(undefined, undefined, { on }).catch(
    async (error: unknown) => {
      await real.close();
      throw error;
    },
  );
  return { real, world };
}

it.runIf(POSTGRES_URL)(
  'credits one abandoned lesson session to the item and course when relaunches overlap',
  { timeout: 60_000 },
  async () => {
    const { real, world } = await nativePlayerWorld('cmi5_item_relaunch');
    try {
      const { courseId, learner, cmi5Item } = await packagedCourse(world);
      const first = await start(world, { courseId, learner, itemId: cmi5Item });
      const { attemptId } = first.opened;
      expect((await first.post(first.says('initialized'))).status).toBe(200);
      await ageSession(world, first.opened, 12);

      const path = `/me/courses/${courseId}`;
      const relaunch = () => learner.call('post', `${path}/items/${cmi5Item}/launch`);
      const answers = await meetAt(real, 'attempts', [relaunch, relaunch]);
      expect(statusesOf(answers)).toEqual([200, 200]);
      const launched = answers.map(({ body }) => ItemLaunchResponse.parse(body));
      const time = { timeSpentSeconds: 12, completedAt: null };
      expect(launched.map(({ attempt }) => attempt)).toMatchObject([
        { ...time, attemptId },
        { ...time, attemptId },
      ]);
      expect(new Set(launched.map(({ launchId }) => launchId)).size).toBe(2);
      expect((await first.post(first.sawPage())).status).toBe(401);

      const course = MyCourse.parse((await learner.call('get', path)).body);
      expect(course).toMatchObject({ state: 'in_progress', attempt: time });
      const outline = MyOutline.parse((await learner.call('get', `${path}/outline`)).body);
      expect(outline.modules[0]?.items.find(({ id }) => id === cmi5Item)).toMatchObject({
        state: 'in_progress',
        attempt: { ...time, attemptId },
      });
    } finally {
      await world.close();
    }
  },
);

type MixedCourse = Awaited<ReturnType<typeof packagedCourse>>;

async function checkReviewTime(course: MixedCourse, timeSpentSeconds: number) {
  const { learner, courseId, cmi5Item, enrolmentId } = course;
  const path = `/me/courses/${courseId}`;
  const outline = MyOutline.parse((await learner.call('get', `${path}/outline`)).body);
  const summary = MyCourse.parse((await learner.call('get', path)).body);
  const parent = { state: 'in_progress', attempt: { timeSpentSeconds, completedAt: null } };
  expect(summary).toMatchObject(parent);
  expect(outline).toMatchObject({ ...parent, itemCounts: { completed: 1, total: 2 } });
  const lesson = outline.modules[0].items.find(({ id }) => id === cmi5Item);
  expect(lesson).toMatchObject({
    state: 'completed',
    attempt: { timeSpentSeconds, completedAt: expect.any(String) },
  });
  const stored = await w.db
    .select({ itemId: schema.attempts.itemId, timeSpentSeconds: schema.attempts.timeSpentSeconds })
    .from(schema.attempts)
    .where(eq(schema.attempts.enrolmentId, enrolmentId));
  expect(stored.find((row) => row.itemId === null)).toMatchObject({ timeSpentSeconds });
  expect(stored.find((row) => row.itemId === cmi5Item)).toMatchObject({ timeSpentSeconds });
  return lesson?.attempt?.completedAt;
}

it('credits a passed cmi5 lesson to the mixed course once when it reopens for review', async () => {
  const archive = cmi5Zip(courseXml({ attributes: 'moveOn="CompletedAndPassed"' }));
  const course = await packagedCourse(w, archive);
  const seat = { courseId: course.courseId, learner: course.learner, itemId: course.cmi5Item };
  const first = await start(w, seat);
  expect((await first.post(first.says('initialized'))).status).toBe(200);
  await ageSession(w, first.opened, 1);

  // Neither visit sends Terminated. Only the first visit has been abandoned so far.
  const second = await start(w, seat);
  const result = await second.post(
    second.says('initialized'),
    second.says('completed', COMPLETED),
    second.says('passed', PASSED),
  );
  expect(result.status).toBe(200);
  await ageSession(w, second.opened, 12);
  const completedAt = await checkReviewTime(course, 1);

  const review = await start(w, seat);
  expect(review.opened.named('registration')).toBe(second.opened.named('registration'));
  expect(review.opened.launchId).not.toBe(second.opened.launchId);
  const query = review.state('LMS.LaunchData');
  const data = await review.send('get', 'activities/state', { query });
  expect(data.body).toMatchObject({ launchMode: 'Review' });
  expect(review.opened.attempt).toMatchObject({
    attemptId: first.opened.attemptId,
    timeSpentSeconds: 13,
    completedAt,
  });
  expect(await checkReviewTime(course, 13)).toBe(completedAt);
  expect((await review.post(review.says('initialized'))).status).toBe(200);
  expect(await checkReviewTime(course, 13)).toBe(completedAt);
});

async function finishPackages(
  world: PlayerWorld,
  { courseId, learner, scormItem, cmi5Item }: MixedCourse,
) {
  const opened = await launch(learner, courseId, scormItem);
  const { pathname: path, hostname: host } = new URL(opened.scorm?.playerUrl ?? '');
  const played = { attemptId: opened.attempt.attemptId, path, host, page: 0 };
  expect((await sessionOf(world, played)).status).toBe(200);
  expect(
    (
      await commit(world, played, 0, {
        'cmi.core.lesson_status': 'passed',
        'cmi.core.score.raw': '90',
      })
    ).status,
  ).toBe(200);

  const au = await start(world, { courseId, learner, itemId: cmi5Item });
  const finished = await au.post(
    au.says('initialized'),
    au.says('completed', COMPLETED),
    au.says('passed', { ...PASSED, score: { scaled: 0.82 } }),
    au.says('terminated', { duration: 'PT1S' }),
  );
  expect(finished.status).toBe(200);
}

it('keeps the other lesson score when a renewal replaces one final score', async () => {
  const archive = cmi5Zip(courseXml({ attributes: 'moveOn="CompletedAndPassed"' }));
  const course = await packagedCourse(w, archive);
  const { learner, courseId, enrolmentId, scormItem, cmi5Item } = course;
  const who = { id: enrolmentId, courseId, userId: learner.id, organisationId: w.org };
  await giveCertificates(w.db, who);
  const admin = await w.actor(['admin']);
  const path = `/courses/${courseId}`;
  const weights = [scormItem, cmi5Item].map((itemId) => ({ itemId, weight: 1 }));
  const change = { was: { enabled: false }, settings: { enabled: true, weights } };
  expect((await admin.call('put', `${path}/grade-settings`, change)).status).toBe(200);
  await finishPackages(w, course);
  await expiresIn(w.db, who, 10);

  const check = async (scaled: number, score: number) => {
    const own = await learner.call('get', `/me${path}/grades`);
    const staff = await admin.call('get', `/progress${path}/gradebook`);
    const expected = {
      grade: { status: 'graded', score },
      scores: [
        { lessonId: scormItem, raw: 90 },
        { lessonId: cmi5Item, scaled },
      ],
    };
    expect(MyCourseGrades.parse(own.body)).toMatchObject(expected);
    expect(Gradebook.parse(staff.body).items).toMatchObject([{ userId: learner.id, ...expected }]);
  };
  await check(0.82, 0.86);
  expect((await learner.call('post', `/me${path}/certificate/renewal`)).status).toBe(200);
  const next = await start(w, { learner, courseId, itemId: cmi5Item });
  expect((await next.post(next.says('initialized'))).status).toBe(200);
  await check(0.82, 0.86);
  const result = await next.post(
    next.says('completed', COMPLETED),
    next.says('passed', { ...PASSED, score: { scaled: 0.92 } }),
  );
  expect(result.status).toBe(200);
  await check(0.92, 0.91);
});

async function addReading({ author }: PlayerWorld, courseId: string): Promise<string> {
  const path = `/courses/${courseId}/modules`;
  const {
    revision,
    modules: [module],
  } = CourseModules.parse((await author.call('get', path)).body);
  const saved = await author.call('put', path, {
    revision,
    wasPublished: true,
    modules: [
      {
        id: module.id,
        title: module.title,
        items: [
          ...module.items.map(({ id, title, description }) => ({ id, title, description })),
          {
            title: 'Follow-up reading',
            content: {
              kind: 'link',
              url: 'https://example.test/followup',
              completionRule: 'on_confirm',
            },
          },
        ],
      },
    ],
  });
  expect(saved.status).toBe(200);
  return CourseModules.parse(saved.body).modules[0].items[2].id;
}

async function readMixedCourse(world: PlayerWorld, admin: Actor, course: MixedCourse) {
  const { enrolmentId, courseId, learner, scormItem, cmi5Item } = course;
  const outline = MyOutline.parse(
    (await learner.call('get', `/me/courses/${courseId}/outline`)).body,
  );
  const result = await admin.call('get', `/progress/courses/${courseId}/learners`);
  const [report] = CourseProgress.parse(result.body).items;
  expect(report.enrolmentId).toBe(enrolmentId);
  const [enrolment] = await world.db
    .select()
    .from(schema.enrolments)
    .where(eq(schema.enrolments.id, enrolmentId));
  const attempts = await world.db
    .select()
    .from(schema.attempts)
    .where(
      and(
        eq(schema.attempts.enrolmentId, enrolmentId),
        inArray(schema.attempts.itemId, [scormItem, cmi5Item]),
      ),
    )
    .orderBy(schema.attempts.itemId);
  expect(report.completedAt).toBe(outline.completedAt);
  expect(enrolment.completedAt?.toISOString()).toBe(outline.completedAt);
  return {
    outline,
    history: { completedAt: outline.completedAt, scores: report.scores, attempts },
  };
}

it.runIf(POSTGRES_URL)(
  'keeps mixed package results and the original completion when a lesson is added later',
  { timeout: 60_000 },
  async () => {
    const { world } = await nativePlayerWorld('mixed_course_added_lesson');
    try {
      const archive = cmi5Zip(courseXml({ attributes: 'moveOn="CompletedAndPassed"' }));
      const course = await packagedCourse(world, archive);
      const { courseId, learner, scormItem, cmi5Item } = course;
      const admin = await world.actor(['admin']);
      await finishPackages(world, course);

      const read = () => readMixedCourse(world, admin, course);
      const before = await read();
      expect(before.outline).toMatchObject({
        state: 'completed',
        itemCounts: { total: 2, completed: 2 },
      });
      expect(before.history.completedAt).toBeTruthy();
      expect(before.history.attempts).toHaveLength(2);
      expect(before.history.scores).toMatchObject([
        { item: { id: scormItem }, raw: 90, verdict: 'passed' },
        { item: { id: cmi5Item }, scaled: 0.82, verdict: 'passed' },
      ]);

      const itemId = await addReading(world, courseId);
      const midway = await read();
      expect(midway.outline).toMatchObject({
        state: 'completed',
        itemCounts: { total: 3, completed: 2 },
      });
      expect(midway.outline.modules[0].items.at(-1)).toMatchObject({
        id: itemId,
        state: 'not_started',
        attempt: null,
      });
      expect(midway.history).toEqual(before.history);

      const { attempt } = await launch(learner, courseId, itemId);
      expect(
        (await learner.call('post', `/me/attempts/${attempt.attemptId}/complete`)).status,
      ).toBe(200);
      const after = await read();
      expect(after.outline).toMatchObject({
        state: 'completed',
        itemCounts: { total: 3, completed: 3 },
      });
      expect(after.history).toEqual(before.history);
    } finally {
      await world.close();
    }
  },
);

describe('a course with one item, for every kind that needs no outside tool', () => {
  const { courses, enrolments, ITEM_KINDS } = schema;
  type Kind = Exclude<(typeof ITEM_KINDS)[number], 'lti'>;
  // A tool needs a server of its own to open: lti/__tests__/lesson.e2e.test.ts has that one.
  const KINDS = ITEM_KINDS.filter((kind): kind is Kind => kind !== 'lti');
  const VALUES: Record<Kind, object | Buffer> = {
    link: {},
    video: VIDEO_ITEM,
    coach: COACH_ITEM,
    roleplay: ROLEPLAY_ITEM,
    scorm: packageZip(),
    cmi5: cmi5Zip(),
    page: PAGE_ITEM,
    file: FILE_ITEM,
    session: SESSION_ITEM,
    questions: questionsItem({ category: 'Safety', count: 1 }),
    collection: collectionItem(),
    assignment: ASSIGNMENT_ITEM,
    poll: pollItem(pollOf()),
  };

  /** What a page and a file have in place of an address. */
  async function partOf(kind: Kind) {
    if (kind === 'page') {
      return { pageId: (await seedPage(w.db, w.org)).pageId };
    }
    return kind === 'file' ? { fileId: await seedLessonFile(w.db, w.org) } : {};
  }

  async function courseOf(kind: Kind) {
    const nothing = { published: false, kind: null, contentUrl: null, completionRule: null };
    const courseId = await seedCourse(w.db, w.org, nothing);
    const module = await seedModule(w.db, { organisationId: w.org, courseId });
    const values = VALUES[kind];
    if (!Buffer.isBuffer(values)) {
      const own = await partOf(kind);
      return { courseId, itemId: await seedItem(w.db, module, 0, { ...values, ...own }) };
    }
    const path = `/courses/${courseId}/modules/${module.id}/${kind}-package`;
    const res = await w.author.upload(path, values, undefined, 'post');
    return { courseId, itemId: (res.body as { itemId: string }).itemId };
  }

  it.each(KINDS)('publishes a %s exactly when a learner can open it', async (kind) => {
    const { courseId, itemId } = await courseOf(kind);
    const learner = await w.actor();
    const enrolment = { organisationId: w.org, userId: learner.id, courseId };
    await w.db.insert(enrolments).values(enrolment);

    const published = (await w.author.call('post', `/courses/${courseId}/publish`)).status;
    // As if it had been published all the same.
    await w.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
    const path = `/me/courses/${courseId}/items/${itemId}/launch`;
    const { status: opened, body } = await learner.call('post', path);

    const canBeOpened = kind !== 'coach' && kind !== 'roleplay';
    expect([published, opened]).toEqual(canBeOpened ? [200, 200] : [409, 409]);
    if (canBeOpened) {
      expect(ItemLaunchResponse.parse(body).content.kind).toBe(kind);
    }
  });
});
