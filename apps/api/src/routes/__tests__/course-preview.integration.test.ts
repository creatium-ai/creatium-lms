import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  COURSE_KINDS,
  type CourseKind,
  ErrorBody,
  ItemLaunchResponse,
  ItemPage,
  MyOutline,
} from '@open-lms/contracts';
import { deleteCourse, schema } from '@open-lms/db';
import {
  ASSIGNMENT_ITEM,
  COACH_ITEM,
  collectionItem,
  FILE_ITEM,
  hideItem,
  PAGE_ITEM,
  pageDoc,
  pollItem,
  pollOf,
  questionsItem,
  seedQuestion,
  ROLEPLAY_ITEM,
  seedCmi5Package,
  seedCourse,
  type seedInModules,
  seedItem,
  seedLessonFile,
  seedLtiTool,
  seedModule,
  seedPage,
  seedScormPackage,
  SESSION_ITEM,
  toolItem,
  unnamed,
  VIDEO_ITEM,
} from '@open-lms/db/testing';
import { changedIn, everyRow } from '../../__tests__/every-row.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

type NewItem = Parameters<typeof seedInModules>[2][number];

const LINK = { kind: 'link', title: 'Read the guide' } as const;
const PACKAGE = { contentUrl: null, completionRule: 'content_reports' } as const;

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
  // The first request after a sign-in may keep the roles that came with it, whatever it asks for.
  await author.call('get', '/me');
});
afterAll(() => w.close());

/** A course that nobody has and that is not published. */
async function draftOf(items: NewItem[], more: object = {}) {
  const nothing = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
  const courseId = await seedCourse(w.db, w.org, { ...nothing, published: false, ...more });
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const ids: string[] = [];
  for (const [position, item] of items.entries()) {
    ids.push(await seedItem(w.db, module, position, item));
  }
  return { courseId, items: ids };
}

const enrol = (learner: Actor, courseId: string) =>
  w.db.insert(schema.enrolments).values({ organisationId: w.org, userId: learner.id, courseId });

const outline = (courseId: string, as = author) =>
  as.call('get', `/courses/${courseId}/preview/outline`);
const open = (courseId: string, itemId: string, as = author) =>
  as.call('post', `/courses/${courseId}/preview/items/${itemId}/open`);

const refusal = ({ status, body }: { status: number; body: unknown }) => {
  const { code, message } = ErrorBody.parse(body).error;
  return { status, code, message };
};

const pageItem = async (): Promise<NewItem> => {
  const { pageId } = await seedPage(w.db, w.org, 'Mind the step');
  return { ...PAGE_ITEM, pageId };
};

// Every kind is named here: a new one fails this file until someone says what the preview does.
// This server plays no packages. One that does is in scorm/preview.
const fileItem = async () => ({ ...FILE_ITEM, fileId: await seedLessonFile(w.db, w.org) });

const KINDS: Record<CourseKind, { answer: number; item: () => Promise<NewItem> }> = {
  link: { answer: 200, item: async () => LINK },
  page: { answer: 200, item: pageItem },
  video: { answer: 200, item: async () => VIDEO_ITEM },
  scorm: { answer: 503, item: async () => ({ ...PACKAGE, kind: 'scorm', title: 'Play' }) },
  cmi5: { answer: 503, item: async () => ({ ...PACKAGE, kind: 'cmi5', title: 'Play' }) },
  lti: { answer: 409, item: async () => toolItem((await seedLtiTool(w.db, w.org)).id) },
  coach: { answer: 409, item: async () => COACH_ITEM },
  roleplay: { answer: 409, item: async () => ROLEPLAY_ITEM },
  file: { answer: 409, item: fileItem },
  session: { answer: 409, item: async () => SESSION_ITEM },
  questions: {
    answer: 409,
    item: async () => questionsItem({ questionIds: [await seedQuestion(w.db, w.org)] }),
  },
  collection: { answer: 409, item: async () => collectionItem() },
  poll: { answer: 200, item: async () => pollItem(pollOf()) },
  assignment: { answer: 409, item: async () => ASSIGNMENT_ITEM },
};

describe('the outline of a course in the preview', () => {
  it('is what its learners will see before they start, of a draft too', async () => {
    const { courseId, items } = await draftOf([LINK, VIDEO_ITEM], { title: 'Fire safety' });

    const res = await outline(courseId);

    expect(res.status).toBe(200);
    const seen = MyOutline.parse(res.body);
    expect(seen).toMatchObject({
      ...{ courseId, title: 'Fire safety', state: 'not_started', available: true },
      ...{ attempt: null, completedAt: null, dueAt: null },
      itemCounts: { total: 2, completed: 0 },
    });
    expect(seen).not.toHaveProperty('endsAt');
    expect(seen.modules[0].items).toMatchObject([
      { id: items[0], linkHost: 'example.test', state: 'not_started', attempt: null },
      { id: items[1], completion: { rule: 'watched_share', percent: 90 }, attempt: null },
    ]);
  });

  it('shows a package wait before enrollment just as it shows course order', async () => {
    const { courseId, items } = await draftOf([await KINDS.scorm.item(), await KINDS.scorm.item()]);
    const first = await seedScormPackage(w.db, w.org, courseId, {
      target: { itemId: items[0] },
      lessonOrder: { identifier: 'A' },
    });
    await seedScormPackage(w.db, w.org, courseId, {
      target: { itemId: items[1] },
      storagePrefix: first.storagePrefix,
      lessonOrder: { identifier: 'B', rule: { id: 'A' } },
    });
    const [prior, next] = MyOutline.parse((await outline(courseId)).body).modules[0].items;
    expect(prior.opensAfter).toBeUndefined();
    expect(next).toMatchObject({
      attempt: null,
      hasPrerequisites: true,
      opensAfter: {
        id: prior.id,
        title: prior.title,
        alternatives: [prior.id],
        condition: 'you pass or complete "Play"',
      },
    });
  });

  it('says which lessons are enough when a package accepts either of two', async () => {
    const packed = KINDS.scorm.item;
    const { courseId, items } = await draftOf([await packed(), await packed(), await packed()]);
    const first = await seedScormPackage(w.db, w.org, courseId, {
      target: { itemId: items[0] },
      lessonOrder: { identifier: 'A' },
    });
    const together = { storagePrefix: first.storagePrefix };
    await seedScormPackage(w.db, w.org, courseId, {
      ...{ ...together, target: { itemId: items[1] }, lessonOrder: { identifier: 'B' } },
    });
    const rule = { minimum: 1, of: [{ id: 'A' }, { id: 'B' }] };
    await seedScormPackage(w.db, w.org, courseId, {
      ...{ ...together, target: { itemId: items[2] }, lessonOrder: { identifier: 'C', rule } },
    });
    const seen = MyOutline.parse((await outline(courseId)).body).modules[0].items;
    expect(seen[2].opensAfter).toMatchObject({
      alternatives: [items[0], items[1]],
      enough: [[items[0]], [items[1]]],
    });
  });

  it('shows the same optional lesson and required count in preview and the learner outline', async () => {
    const { courseId } = await draftOf([LINK, { ...LINK, optional: true }], { published: true });
    await enrol(author, courseId);
    const mine = await author.call('get', '/me/courses/' + courseId + '/outline');
    for (const response of [await outline(courseId), mine]) {
      const read = MyOutline.parse(response.body);
      expect(read.itemCounts).toEqual({ total: 1, completed: 0 });
      expect(read.modules[0].items[1].optional).toBe(true);
    }
  });

  it('says which package Creatium made, to the author and not to a learner', async () => {
    const packed = await KINDS.scorm.item();
    const { courseId, items } = await draftOf([packed, packed, packed], { published: true });
    const [made, uploaded, replaced] = items.map((itemId) => ({ target: { itemId } }));
    await seedScormPackage(w.db, w.org, courseId, { ...made, mayRecord: true });
    await seedScormPackage(w.db, w.org, courseId, uploaded);
    await seedScormPackage(w.db, w.org, courseId, { ...replaced, mayRecord: true });
    await seedScormPackage(w.db, w.org, courseId, replaced);
    await enrol(author, courseId);

    const seen = MyOutline.parse((await outline(courseId)).body).modules[0].items;
    const mine = await author.call('get', `/me/courses/${courseId}/outline`);

    expect(seen.map(({ atCreatium }) => atCreatium)).toEqual([true, undefined, undefined]);
    expect(mine.status).toBe(200);
    expect(MyOutline.parse(mine.body).itemCounts.total).toBe(3);
    expect(JSON.stringify(mine.body)).not.toContain('atCreatium');
  });

  it('says which cmi5 package plays from another site, and not to a learner', async () => {
    const packed = await KINDS.cmi5.item();
    const { courseId, items } = await draftOf([packed, packed, packed], { published: true });
    const [outside, inside, replaced] = items.map((itemId) => ({ target: { itemId } }));
    const warnings = ['external-url'];
    await seedCmi5Package(w.db, w.org, courseId, { ...outside, warnings });
    await seedCmi5Package(w.db, w.org, courseId, inside);
    await seedCmi5Package(w.db, w.org, courseId, { ...replaced, warnings });
    await seedCmi5Package(w.db, w.org, courseId, replaced);
    await enrol(author, courseId);

    const seen = MyOutline.parse((await outline(courseId)).body).modules[0].items;
    const mine = await author.call('get', `/me/courses/${courseId}/outline`);

    expect(seen.map(({ onOtherSite }) => onOtherSite)).toEqual([true, undefined, undefined]);
    expect(MyOutline.parse(mine.body).itemCounts.total).toBe(3);
    expect(JSON.stringify(mine.body)).not.toContain('onOtherSite');
  });

  it('says that lessons open in order, and leaves who waits to the page', async () => {
    const { courseId, items } = await draftOf([LINK, LINK], { inOrder: true });

    const seen = MyOutline.parse((await outline(courseId)).body);
    const free = await draftOf([LINK]);

    expect(seen.inOrder).toBe(true);
    expect(seen.modules[0].items.map(({ id }) => id)).toEqual(items);
    // It alone knows what was done in it.
    expect(JSON.stringify(seen)).not.toContain('opensAfter');
    expect((await outline(free.courseId)).body).not.toHaveProperty('inOrder');
  });

  it('has one lesson for a course that was never divided, and none for an empty one', async () => {
    const whole = await seedCourse(w.db, w.org, { published: false });
    const empty = await draftOf([]);

    const one = MyOutline.parse((await outline(whole)).body);
    const none = MyOutline.parse((await outline(empty.courseId)).body);

    expect(one.modules).toMatchObject([{ id: whole, items: [{ id: whole, kind: 'link' }] }]);
    expect(none.itemCounts.total).toBe(0);
  });

  it('shows nothing of how far the author is as a learner', async () => {
    const { courseId, items } = await draftOf([LINK], { published: true });
    await enrol(author, courseId);
    const at = `/me/courses/${courseId}/items/${items[0]}/launch`;
    expect((await author.call('post', at)).status).toBe(200);

    const seen = MyOutline.parse((await outline(courseId)).body);

    expect(seen.modules[0].items[0]).toMatchObject({ state: 'not_started', attempt: null });
  });
});

describe('a lesson in the preview', () => {
  it.each(COURSE_KINDS)('of kind %s writes nothing at all', async (kind) => {
    const { answer, item } = KINDS[kind];
    const { courseId, items } = await draftOf([await item()]);
    const before = await everyRow(w);

    const seen = await outline(courseId);
    const res = await open(courseId, items[0]);

    expect(changedIn(before, await everyRow(w))).toEqual([]);
    expect(seen.status).toBe(200);
    expect(MyOutline.parse(seen.body).modules[0].items).toMatchObject([{ id: items[0], kind }]);
    expect(res.status).toBe(answer);
    if (answer === 200) {
      const opened = ItemLaunchResponse.parse(res.body);
      expect(opened).toMatchObject({ content: { kind }, item: { id: items[0] } });
      expect(opened).toMatchObject({ playback: null, scorm: null, cmi5: null });
    }
  });

  // Without this the test above could pass because the comparison sees nothing.
  it('would be found writing: a real launch changes these tables', async () => {
    const { courseId, items } = await draftOf([LINK], { published: true });
    const learner = await w.actor();
    await enrol(learner, courseId);
    const before = await everyRow(w);

    await learner.call('post', `/me/courses/${courseId}/items/${items[0]}/launch`);

    expect(changedIn(before, await everyRow(w))).toEqual([
      'attempts',
      'learner_activity',
      'learning_events',
    ]);
  });

  it('brings the words of a page', async () => {
    const { courseId, items } = await draftOf([await pageItem()]);

    const opened = ItemLaunchResponse.parse((await open(courseId, items[0])).body);

    expect(opened.page?.content[0]).toEqual(pageDoc('Mind the step').content[0]);
  });

  it('has the words around a package before it is started', async () => {
    const { pageId } = await seedPage(w.db, w.org, 'Mind the step');
    const { courseId, items } = await draftOf([
      { ...PACKAGE, kind: 'scorm', title: 'Play', pageId },
      LINK,
    ]);
    const [packed, plain] = await Promise.all(
      items.map((id) => author.call('get', `/courses/${courseId}/preview/items/${id}/page`)),
    );

    expect(ItemPage.parse(packed.body).page.content[0]).toEqual(
      pageDoc('Mind the step').content[0],
    );
    expect(plain.status).toBe(404);
  });

  it('is done by opening it where a learner would be', async () => {
    const { courseId, items } = await draftOf([{ ...LINK, completionRule: 'on_open' }, LINK]);

    const [done, begun] = await Promise.all(items.map((id) => open(courseId, id)));

    expect(ItemLaunchResponse.parse(done.body).attempt).toMatchObject({ progress: 1 });
    expect(ItemLaunchResponse.parse(done.body).attempt.completedAt).not.toBeNull();
    expect(ItemLaunchResponse.parse(begun.body).attempt).toMatchObject({
      ...{ progress: 0, completedAt: null },
    });
  });

  it('gives no attempt that the routes of a learner know', async () => {
    const { courseId, items } = await draftOf([LINK]);
    const { attempt, launchId } = ItemLaunchResponse.parse((await open(courseId, items[0])).body);
    const at = `/me/attempts/${attempt.attemptId}`;
    const report = { launchId, positionSeconds: 1, watchedSeconds: 1 };

    expect((await author.call('post', `${at}/complete`)).status).toBe(404);
    expect((await author.call('post', `${at}/progress`, report)).status).toBe(404);
  });
});

describe('who may see a preview', () => {
  it('nobody without the right to change courses, whatever the course', async () => {
    const { courseId, items } = await draftOf([LINK], { published: true });
    const learner = await w.actor();
    await enrol(learner, courseId);
    const nowhere = randomUUID();

    const [real, unknown] = [await outline(courseId, learner), await outline(nowhere, learner)];

    expect(refusal(real)).toEqual(refusal(unknown));
    expect(real.status).toBe(403);
    expect((await open(courseId, items[0], learner)).status).toBe(403);
  });

  it('nobody of another company: for them there is no such course', async () => {
    const { courseId, items } = await draftOf([LINK]);
    const stranger = await w.actor(['author'], w.otherOrg);
    const nowhere = randomUUID();

    expect(refusal(await outline(courseId, stranger))).toMatchObject({ status: 404 });
    expect(refusal(await outline(courseId, stranger))).toEqual(
      refusal(await outline(nowhere, stranger)),
    );
    expect(refusal(await open(courseId, items[0], stranger))).toEqual(
      refusal(await open(nowhere, items[0], stranger)),
    );
  });

  it('nobody once the right is taken away', async () => {
    const { courseId } = await draftOf([LINK]);
    const former = await w.actor(['author']);
    expect((await outline(courseId, former)).status).toBe(200);

    await w.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, former.id));

    expect((await outline(courseId, former)).status).toBe(403);
  });
});

describe('a course that changes while its preview is open', () => {
  it('goes on when it is published or unpublished', async () => {
    const { courseId, items } = await draftOf([LINK]);
    for (const published of [true, false]) {
      await w.db.update(schema.courses).set({ published }).where(eq(schema.courses.id, courseId));
      expect((await outline(courseId)).status).toBe(200);
      expect((await open(courseId, items[0])).status).toBe(200);
    }
  });

  it('is not found once it is deleted, and neither is a lesson that was taken out', async () => {
    const { courseId, items } = await draftOf([LINK, LINK]);
    await hideItem(w.db, items[1]);
    expect(refusal(await open(courseId, items[1]))).toMatchObject({ code: 'not_found' });
    expect(MyOutline.parse((await outline(courseId)).body).itemCounts.total).toBe(1);

    await deleteCourse(w.db, unnamed(w.org), courseId);

    expect(refusal(await outline(courseId))).toMatchObject({ code: 'not_found' });
    expect(refusal(await open(courseId, items[0]))).toMatchObject({ code: 'not_found' });
  });

  it('finds no lesson of another course', async () => {
    const [one, other] = [await draftOf([LINK]), await draftOf([LINK])];

    expect((await open(one.courseId, other.items[0])).status).toBe(404);
  });
});
