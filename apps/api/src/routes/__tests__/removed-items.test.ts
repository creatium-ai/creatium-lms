import { randomUUID } from 'node:crypto';
import {
  CourseModules,
  MAX_COURSE_ITEMS,
  MAX_MODULE_ITEMS,
  RemovedItemList,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  COACH_ITEM,
  removalOf,
  seedCourse,
  seedItem,
  seedLtiTool,
  seedModule,
  toolItem,
  VIDEO_ITEM,
} from '@open-lms/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, published: false };

let w: World;
let author: Actor;
let courseId: string;
let lessons: Record<'guide' | 'talk' | 'coach', string>;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());
beforeEach(async () => {
  courseId = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId }, 0, 'Basics');
  lessons = {
    guide: await seedItem(w.db, module, 0, { title: 'Guide' }),
    talk: await seedItem(w.db, module, 1, { title: 'Talk' }),
    coach: await seedItem(w.db, module, 2, { ...COACH_ITEM, title: 'Coach' }),
  };
});

const at = (itemId?: string) =>
  `/courses/${courseId}/removed-items${itemId ? `/${itemId}/restore` : ''}`;
/** Restores one, as someone who sees the removal there is. */
const restore = async (itemId: string, removal?: string, wasPublished?: boolean) => {
  const query = new URLSearchParams({ removal: removal ?? (await removalOf(w.db, itemId)) });
  if (wasPublished !== undefined) {
    query.set('wasPublished', String(wasPublished));
  }
  return author.call('post', `${at(itemId)}?${query}`);
};
const list = async (query = '') =>
  RemovedItemList.parse((await author.call('get', `${at()}${query}`)).body);

/** Saves the course with only these lessons. */
async function keepOnly(...ids: string[]) {
  const { body } = await author.call('get', `/courses/${courseId}/modules`);
  const { revision, modules } = CourseModules.parse(body);
  const items = modules.flatMap((module) => module.items).filter(({ id }) => ids.includes(id));
  const kept = items.map(({ id, title }) => ({ id, title }));
  const saved = { revision, modules: [{ title: 'Basics', items: kept }] };
  expect((await author.call('put', `/courses/${courseId}/modules`, saved)).status).toBe(200);
}

it('restores an optional lesson only after a required one is back', async () => {
  const module = await seedModule(w.db, { organisationId: w.org, courseId }, 1, 'Practice');
  const extra = await seedItem(w.db, module, 0, { optional: true });
  await keepOnly();
  const refused = await restore(extra);
  expect(refused.status).toBe(409);
  expect(refused.body.error).toMatchObject({
    message: 'Keep at least one required lesson in the course.',
    details: [{ path: 'modules' }],
  });
  expect((await restore(lessons.guide)).status).toBe(200);
  expect((await restore(extra)).status).toBe(200);
});

it('lists the lessons taken out, page by page', async () => {
  await keepOnly(lessons.guide, lessons.talk);
  await keepOnly(lessons.guide);
  const first = await list('?limit=1');
  const rest = await list(`?limit=1&cursor=${first.nextCursor}`);
  expect([...first.items, ...rest.items]).toMatchObject([
    { id: lessons.talk, title: 'Talk', kind: 'link', started: false },
    { id: lessons.coach, title: 'Coach', kind: 'coach', started: false },
  ]);
});

it('brings one back, answers the course and logs only ids', async () => {
  await keepOnly(lessons.guide);
  const answer = await restore(lessons.talk);
  expect(answer.status).toBe(200);
  const { modules } = CourseModules.parse(answer.body);
  expect(modules).toMatchObject([{ items: [{ title: 'Guide' }, { id: lessons.talk }] }]);
  expect((await list()).items.map(({ id }) => id)).toEqual([lessons.coach]);
  const line = w
    .logLines()
    .find((entry) => entry.msg === 'removed lesson restored' && entry.courseId === courseId);
  expect(line).toMatchObject({ courseId, itemId: lessons.talk });
  expect(JSON.stringify(line)).not.toContain('Talk');
});

it.each([
  ['an older removal than the last one', '?removal=2026-03-01T10:00:00.000000Z'],
  ['no removal at all', ''],
])('refuses a restore that names %s, and says so', async (_which, query) => {
  await keepOnly(lessons.guide);
  const before = await list();
  const { status, body } = await author.call('post', `${at(lessons.talk)}${query}`);
  expect([status, body.error.code]).toEqual([409, 'conflict']);
  expect(body.error.message).toContain('removed again');
  expect(body.error.details).toMatchObject([{ path: 'query.removal' }]);
  expect(await list()).toEqual(before);
});

it('answers a restore that is sent again as one of a lesson that is not removed', async () => {
  await keepOnly(lessons.guide);
  const { removal } = (await list()).items.find(({ id }) => id === lessons.talk)!;
  expect((await restore(lessons.talk, removal)).status).toBe(200);
  expect((await restore(lessons.talk, removal)).status).toBe(404);
});

it('refuses one that learners cannot open, while the course is published', async () => {
  await keepOnly(lessons.guide);
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const answer = await restore(lessons.coach, undefined, true);
  expect([answer.status, answer.body.error.code]).toEqual([409, 'item_not_openable']);
});

it('points to the last module when it is full', async () => {
  await keepOnly(lessons.guide);
  const module = await seedModule(w.db, { organisationId: w.org, courseId }, 1, 'Full');
  await Promise.all(
    Array.from({ length: MAX_MODULE_ITEMS }, (_, at) => seedItem(w.db, module, at)),
  );
  const { status, body } = await restore(lessons.talk);
  expect([status, body.error.code]).toEqual([409, 'conflict']);
  expect(body.error.details).toMatchObject([{ path: 'moduleId' }]);
});

it('points to a full course even when the last module has room', async () => {
  await keepOnly(lessons.guide);
  const course = { organisationId: w.org, courseId };
  // One lesson is already in Basics. Fill the course without overfilling any module.
  const left = MAX_COURSE_ITEMS - 1;
  for (let start = 0; start < left; start += MAX_MODULE_ITEMS) {
    const module = await seedModule(w.db, course, 1 + start / MAX_MODULE_ITEMS);
    const length = Math.min(left - start, MAX_MODULE_ITEMS);
    const rows = Array.from({ length }, (_, position) => ({
      ...VIDEO_ITEM,
      ...course,
      moduleId: module.id,
      position,
    }));
    await w.db.insert(schema.courseItems).values(rows);
  }
  const before = await list();
  const { status, body } = await restore(lessons.talk);
  expect([status, body.error.code]).toEqual([409, 'conflict']);
  expect(body.error.details).toMatchObject([{ path: 'courseId' }]);
  expect(await list()).toEqual(before);
});

it('points to the missing video length on a published course', async () => {
  const module = await seedModule(w.db, { organisationId: w.org, courseId }, 1);
  const video = await seedItem(w.db, module, 0, { ...VIDEO_ITEM, durationSeconds: null });
  await keepOnly(lessons.guide);
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const before = await list();
  const { status, body } = await restore(video, undefined, true);
  expect([status, body.error.code]).toEqual([409, 'conflict']);
  expect(body.error.details).toMatchObject([{ path: 'durationSeconds' }]);
  expect(await list()).toEqual(before);
});

it('refuses one whose tool was removed, while the course is published, and says which', async () => {
  const tool = await seedLtiTool(w.db, w.org);
  const module = await seedModule(w.db, { organisationId: w.org, courseId }, 1, 'Outside');
  const lab = await seedItem(w.db, module, 0, { ...toolItem(tool.id), title: 'Lab' });
  await keepOnly(lessons.guide);
  await w.db.update(schema.ltiTools).set({ removedAt: new Date() });
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const answer = await restore(lab, undefined, true);
  expect([answer.status, answer.body.error.code]).toEqual([409, 'item_not_openable']);
  expect(answer.body.error.message).toContain('Lab');
  expect((await list()).items.map(({ id }) => id)).toContain(lab);
});

it('keeps a removed lesson out if the course was published before a draft restore arrived', async () => {
  await keepOnly(lessons.guide);
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const before = await list();
  const refused = await restore(lessons.talk);
  expect(refused.status).toBe(409);
  expect(refused.body.error.code).toBe('conflict');
  expect(refused.body.error.details).toMatchObject([{ path: 'query.wasPublished' }]);
  expect(await list()).toEqual(before);
  expect((await restore(lessons.talk, undefined, false)).status).toBe(409);
  expect((await restore(lessons.talk, undefined, true)).status).toBe(200);
});

it('keeps a tool lesson out of a published course when the install has LTI off', async () => {
  const tool = await seedLtiTool(w.db, w.org);
  const module = await seedModule(w.db, { organisationId: w.org, courseId }, 1, 'Outside');
  const lab = await seedItem(w.db, module, 0, { ...toolItem(tool.id), title: 'Lab' });
  await keepOnly(lessons.guide);
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const before = await list();
  const answer = await restore(lab, undefined, true);
  expect([answer.status, answer.body.error.code]).toEqual([409, 'item_not_openable']);
  expect(await list()).toEqual(before);
});

it('knows only what was taken out of this course', async () => {
  expect((await author.call('post', at(lessons.guide))).status).toBe(404);
  expect((await author.call('post', at(randomUUID()))).status).toBe(404);
  courseId = randomUUID();
  expect((await author.call('get', at())).status).toBe(404);
  expect((await author.call('post', at(lessons.guide))).status).toBe(404);
});

it('is not for people who cannot manage courses', async () => {
  const learner = await w.actor();
  expect((await learner.call('get', at())).status).toBe(403);
  expect((await learner.call('post', at(lessons.guide))).status).toBe(403);
});
