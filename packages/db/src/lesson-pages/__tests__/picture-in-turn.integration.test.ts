import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { launchItem } from '../../courses/items/launch.js';
import { confirmCompletion } from '../../courses/progress.js';
import * as schema from '../../schema.js';
import { findMyItemPage } from '../mine.js';
import { findMyLessonPicture } from '../pictures.js';

let test: OpenTestDb;
let org: string;

beforeAll(async () => {
  test = await openTestDb();
  org = await seedOrganisation(test.db);
});
afterAll(() => test.close());

/** A course of two lessons for one learner, and the picture in the page of the second. */
async function secondLesson() {
  const [first, second] = [await seedPage(test.db, org), await seedPage(test.db, org)];
  const pages = [first, second].map(({ pageId }) => ({ ...PAGE_ITEM, pageId }));
  const { organisationId, userId, courseId, items } = await seedInModules(test.db, org, pages);
  const [firstId, itemId] = items;
  const who = { organisationId, userId, courseId };
  const ask = { ...who, itemId, pictureId: second.pictureId };
  return { who, firstId, itemId, ask };
}

const putInOrder = (courseId: string) =>
  test.db.update(schema.courses).set({ inOrder: true }).where(eq(schema.courses.id, courseId));

async function begin(who: Parameters<typeof launchItem>[1]) {
  const launched = await launchItem(test.db, who);
  if (launched.status !== 'launched') {
    throw new Error(`the launch was refused: ${launched.status}`);
  }
  return launched.attempt.id;
}

const shown = async (ask: Parameters<typeof findMyLessonPicture>[1]) =>
  (await findMyLessonPicture(test.db, ask))?.id;

describe('a picture in a lesson of a course that opens in order', () => {
  it('is not given while its lesson waits for another', async () => {
    const { who, firstId, ask } = await secondLesson();
    await putInOrder(who.courseId);
    expect(await findMyItemPage(test.db, ask)).toBeUndefined();
    expect(await shown(ask)).toBeUndefined();
    const attemptId = await begin({ ...who, itemId: firstId });
    expect(await shown(ask)).toBeUndefined();
    await confirmCompletion(test.db, { ...who, attemptId });
    expect(await findMyItemPage(test.db, ask)).toBeDefined();
    expect(await shown(ask)).toBe(ask.pictureId);
  });

  it('is given for a lesson that was started before, which stays open', async () => {
    const { who, itemId, ask } = await secondLesson();
    await begin({ ...who, itemId });
    await putInOrder(who.courseId);
    expect(await shown(ask)).toBe(ask.pictureId);
  });

  it('is given for a finished lesson', async () => {
    const { who, itemId, ask } = await secondLesson();
    const attemptId = await begin({ ...who, itemId });
    await confirmCompletion(test.db, { ...who, attemptId });
    await putInOrder(who.courseId);
    expect(await shown(ask)).toBe(ask.pictureId);
  });
});
