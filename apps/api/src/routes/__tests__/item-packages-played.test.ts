import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseModules,
  ItemLaunchResponse,
  MyCourse,
  MyOutline,
  UploadedCmi5Item,
  UploadedScormItem,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  COACH_ITEM,
  FILE_ITEM,
  PAGE_ITEM,
  openRealPostgres,
  ROLEPLAY_ITEM,
  seedCourse,
  seedItem,
  seedLessonFile,
  seedModule,
  seedPage,
  type OpenTestDb,
  VIDEO_ITEM,
} from '@open-lms/db/testing';
import { meetAt, POSTGRES_URL, statusesOf } from '../../__tests__/at-once.js';
import { type Actor } from '../../__tests__/world.js';
import { ageSession, cmi5Zip, COMPLETED, start } from '../../cmi5/__tests__/cmi5-world.js';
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
async function packagedCourse(world = w) {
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
  const cmi5 = UploadedCmi5Item.parse((await add('cmi5', cmi5Zip())).body);
  await world.author.call('post', `/courses/${courseId}/publish`);
  const learner = await world.actor();
  await world.db
    .insert(schema.enrolments)
    .values({ organisationId: world.org, userId: learner.id, courseId });
  return { courseId, learner, scormItem: scorm.itemId, cmi5Item: cmi5.itemId };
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

it.runIf(POSTGRES_URL)(
  'credits one abandoned lesson session to the item and course when relaunches overlap',
  { timeout: 60_000 },
  async () => {
    const real = await openRealPostgres(POSTGRES_URL ?? '', 'cmi5_item_relaunch');
    const on = { db: real.db as unknown as OpenTestDb['db'], close: real.close };
    const world = await openPlayerWorld(undefined, undefined, { on }).catch(
      async (error: unknown) => {
        await real.close();
        throw error;
      },
    );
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
