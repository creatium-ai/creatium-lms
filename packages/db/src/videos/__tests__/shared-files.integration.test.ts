import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  expireRemovedLessons,
  seedInModules,
  type InModules,
} from '../../__tests__/course-item-seeds.js';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { LINK_ITEM, removalOf } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { fileItem, READY, seedCaptions, seedVideo } from '../../__tests__/video-seeds.js';
import { companyStorageBytes } from '../../company-storage.js';
import { copyCourse } from '../../courses/copy/index.js';
import { launchItem } from '../../courses/items/launch.js';
import { findCourseModules, restoreItem, saveCourseModules } from '../../courses/modules/index.js';
import * as schema from '../../schema.js';
import { claimVideoGarbage } from '../sweep.js';

const { courseItems, courses, organisations } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const ready = () => seedVideo(t.db, org, null, READY);
const swept = async () =>
  (await claimVideoGarbage(t.db, 1000)).flatMap((row) =>
    row.organisationId === org ? row.id : [],
  );
const usedBytes = async () => {
  const [{ bytes }] = await t.db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, org));
  return bytes;
};
const wholeCourse = (videoId: string) =>
  seedCourse(t.db, org, { ...fileItem(videoId), title: 'Filmed' });
/** Takes every item out of the course. It is unpublished first: a published one needs an item. */
async function emptied({ courseId }: Pick<InModules, 'courseId'>) {
  await t.db.update(courses).set({ published: false }).where(eq(courses.id, courseId));
  const { revision } = (await findCourseModules(t.db, org, courseId))!;
  const saved = await saveCourseModules(t.db, unnamed(org), { courseId, revision, modules: [] });
  expect(saved.status).toBe('saved');
}

describe('the sweep and a file that courses and items share', () => {
  it('leaves it while a course, an item or both play it, and takes it after the last', async () => {
    const [byCourse, byItem, byBoth, byNone] = [
      await ready(),
      await ready(),
      await ready(),
      await ready(),
    ];
    await wholeCourse(byCourse.id);
    const alone = await seedInModules(t.db, org, [fileItem(byItem.id)]);
    const whole = await wholeCourse(byBoth.id);
    const beside = await seedInModules(t.db, org, [fileItem(byBoth.id)]);
    expect(await swept()).toEqual([byNone.id]);

    await emptied(alone);
    await emptied(beside);
    expect(await swept()).not.toContain(byItem.id);
    expect(await expireRemovedLessons(t.db, alone.courseId, beside.courseId)).toEqual({
      deleted: 2,
      released: 0,
    });
    expect(await swept()).toEqual(expect.arrayContaining([byItem.id]));
    const address = { videoId: null, contentUrl: 'https://example.test/v.mp4' };
    expect(await swept()).not.toContain(byBoth.id);
    await t.db.update(courses).set(address).where(eq(courses.id, whole));
    const last = await swept();
    expect(last).toContain(byBoth.id);
    expect(last).not.toContain(byCourse.id);
  });

  it('lets a learner reopen a restored video and releases its file after a later removal expires', async () => {
    const file = await ready();
    const who = await seedInModules(t.db, org, [fileItem(file.id), LINK_ITEM]);
    const [itemId, otherId] = who.items;
    const { courseId } = who;
    const actor = unnamed(org);
    const launch = () => launchItem(t.db, { ...who, itemId });
    const read = async () =>
      (await t.db.select().from(courseItems).where(eq(courseItems.id, itemId)))[0];
    const remove = async () => {
      const { revision } = (await findCourseModules(t.db, org, courseId))!;
      const saved = await saveCourseModules(t.db, actor, {
        courseId,
        revision,
        wasPublished: true,
        modules: [
          {
            id: who.module.id,
            title: 'Videos',
            items: [{ id: otherId, title: 'Link', description: null }],
          },
        ],
      });
      expect(saved.status).toBe('saved');
    };

    const first = await launch();
    if (first.status !== 'launched') {
      throw new Error('Could not start the video before removing it');
    }
    await remove();
    expect(await read()).toMatchObject({
      moduleId: null,
      videoId: file.id,
      removedAt: expect.any(Date),
    });
    expect(await swept()).not.toContain(file.id);
    expect((await launch()).status).toBe('item_not_found');
    const removal = await removalOf(t.db, itemId);
    expect(
      await restoreItem(t.db, actor, { courseId, itemId, removal, wasPublished: true }),
    ).toMatchObject({ status: 'restored' });
    expect(await launch()).toMatchObject({
      status: 'launched',
      item: { id: itemId, videoId: file.id },
      attempt: { id: first.attempt.id },
    });
    await remove();
    expect(await expireRemovedLessons(t.db, courseId)).toEqual({ deleted: 0, released: 1 });
    expect(await read()).toMatchObject({
      moduleId: null,
      videoId: null,
      removedAt: expect.any(Date),
    });
    expect(await swept()).toEqual([file.id]);
    expect(await t.db.$count(schema.attempts, eq(schema.attempts.id, first.attempt.id))).toBe(1);
  });

  it('leaves a file alone in its first minutes', async () => {
    const file = await seedVideo(t.db, org, null, { ...READY, readyAt: new Date() });
    expect(await swept()).not.toContain(file.id);
  });
});

describe('the storage of a company', () => {
  it('counts a file and its captions once, however many play it', async () => {
    const file = await ready();
    const vtt = await seedCaptions(t.db, org, file.id);
    expect(await usedBytes()).toBe(0);
    const total = file.byteSize + Buffer.byteLength(vtt);
    const who = await seedInModules(t.db, org, [fileItem(file.id), fileItem(file.id)]);
    expect(await usedBytes()).toBe(total);
    await wholeCourse(file.id);
    await seedInModules(t.db, org, [fileItem(file.id)]);
    expect(await usedBytes()).toBe(total);
    await emptied(who);
    expect(await usedBytes()).toBe(total);
  });
});

it('a copy of a course plays the same file in its own item', async () => {
  const file = await ready();
  const who = await seedInModules(t.db, org, [fileItem(file.id)]);
  const copy = await copyCourse(t.db, unnamed(org), who.courseId);
  const copyId = typeof copy === 'object' ? copy.course.id : '';
  const modules = await findCourseModules(t.db, org, copyId);
  const [item] = modules?.modules[0].items ?? [];
  expect(item).toMatchObject({ kind: 'video', videoId: file.id, durationSeconds: 600 });
  expect(item.id).not.toBe(who.items[0]);
  expect(await usedBytes()).toBe(file.byteSize);
  await emptied(who);
  expect(await swept()).toEqual([]);
  await emptied({ courseId: copyId });
  expect(await swept()).not.toContain(file.id);
  expect(await expireRemovedLessons(t.db, who.courseId, copyId)).toEqual({
    deleted: 2,
    released: 0,
  });
  expect(await swept()).toEqual([file.id]);
});
