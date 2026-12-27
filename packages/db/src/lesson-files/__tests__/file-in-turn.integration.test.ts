import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hideItem, seedInModules } from '../../__tests__/course-item-seeds.js';
import { FILE_ITEM, seedLessonFile } from '../../__tests__/file-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { launchItem } from '../../courses/items/launch.js';
import { confirmCompletion } from '../../courses/progress.js';
import * as schema from '../../schema.js';
import { lessonFileFor } from '../index.js';

let test: OpenTestDb;
let org: string;

beforeAll(async () => {
  test = await openTestDb();
  org = await seedOrganisation(test.db);
});
afterAll(() => test.close());

/** A course of two files for one learner, and the second of them. */
async function secondLesson() {
  const files = [await seedLessonFile(test.db, org), await seedLessonFile(test.db, org)];
  const lessons = files.map((fileId) => ({ ...FILE_ITEM, fileId }));
  const { organisationId, userId, courseId, items } = await seedInModules(test.db, org, lessons);
  const who = { organisationId, userId, courseId };
  const [firstId, itemId] = items;
  return { who, firstId, itemId, ask: { ...who, itemId }, fileId: files[1] };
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

const given = async (ask: Parameters<typeof lessonFileFor>[1]) =>
  (await lessonFileFor(test.db, ask))?.id;

describe('the file of a lesson in a course that opens in order', () => {
  it('is not given while its lesson waits for another', async () => {
    const { who, firstId, ask, fileId } = await secondLesson();
    expect(await given(ask)).toBe(fileId);
    await putInOrder(who.courseId);
    expect(await given(ask)).toBeUndefined();
    const attemptId = await begin({ ...who, itemId: firstId });
    expect(await given(ask)).toBeUndefined();
    await confirmCompletion(test.db, { ...who, attemptId });
    expect(await given(ask)).toBe(fileId);
  });

  it('is given for a lesson that was started before, which stays open', async () => {
    const { who, itemId, ask, fileId } = await secondLesson();
    await begin({ ...who, itemId });
    await putInOrder(who.courseId);
    expect(await given(ask)).toBe(fileId);
  });

  it('is not given for a lesson that is taken out before its order is looked at', async () => {
    const { who, itemId, ask } = await secondLesson();
    await putInOrder(who.courseId);
    const { db } = test;
    const removing = Object.assign(Object.create(db) as typeof db, {
      transaction: async (run: Parameters<typeof db.transaction>[0]) => {
        await hideItem(db, itemId);
        return db.transaction(run);
      },
    });
    expect(await lessonFileFor(removing, ask)).toBeUndefined();
  });
});
