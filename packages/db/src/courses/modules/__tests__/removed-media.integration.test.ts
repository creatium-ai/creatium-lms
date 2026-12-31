import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { FILE_ITEM, seedLessonFile } from '../../../__tests__/file-seeds.js';
import { LINK_ITEM, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { fileItem, READY, seedVideo } from '../../../__tests__/video-seeds.js';
import { courseItems } from '../../../schema.js';
import { timeText } from '../../raw.js';
import { saveCourseModules } from '../index.js';
import { listRemovedItems } from '../removed.js';
import { restoreItem } from '../restore.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t?.close());

async function fixture() {
  const org = await seedOrganisation(t.db);
  const author = unnamed(org);
  const courseId = await seedCourse(t.db, org, {
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const video = await seedVideo(t.db, org, null, READY);
  const fileId = await seedLessonFile(t.db, org);
  return { org, author, courseId, module, videoId: video.id, fileId };
}

const read = async (id: string) =>
  (
    await t.db
      .select({
        moduleId: courseItems.moduleId,
        removedAt: courseItems.removedAt,
        removal: timeText(sql`${courseItems.removedAt}`),
        fileId: courseItems.fileId,
        videoId: courseItems.videoId,
        contentUrl: courseItems.contentUrl,
      })
      .from(courseItems)
      .where(eq(courseItems.id, id))
  )[0];

it('omits legacy uploads with no source and refuses their exact removal tokens', async () => {
  const { org, author, courseId, module, videoId, fileId } = await fixture();
  const file = await seedItem(t.db, module, 0, { ...FILE_ITEM, fileId });
  const video = await seedItem(t.db, module, 1, fileItem(videoId));
  const retained = await seedItem(t.db, module, 2, LINK_ITEM);
  // Previous releases retained the hidden rows after clearing their media references.
  const hidden = { moduleId: null, removedAt: new Date() };
  await t.db
    .update(courseItems)
    .set({ ...hidden, fileId: null })
    .where(eq(courseItems.id, file));
  await t.db
    .update(courseItems)
    .set({ ...hidden, videoId: null })
    .where(eq(courseItems.id, video));
  await t.db
    .update(courseItems)
    .set({ ...hidden, removedAt: new Date(hidden.removedAt.getTime() - 1000) })
    .where(eq(courseItems.id, retained));

  const page = await listRemovedItems(t.db, {
    organisationId: org,
    courseId,
    limit: 1,
  });
  expect(page?.items.map(({ id }) => id)).toEqual([retained]);
  expect(page?.next).toBeNull();
  for (const itemId of [file, video]) {
    const before = await read(itemId);
    expect(before.removal).toEqual(expect.any(String));
    const answer = await restoreItem(t.db, author, {
      courseId,
      itemId,
      removal: before.removal,
    });
    expect(answer).toEqual({ status: 'item_not_found' });
    expect(await read(itemId)).toEqual(before);
  }
});

it('lists and restores new file, uploaded video, external video and link lessons', async () => {
  const { org, author, courseId, module, videoId, fileId } = await fixture();
  const { videoId: _upload, ...video } = fileItem(videoId);
  const specs = [
    { ...FILE_ITEM, fileId },
    fileItem(videoId),
    { ...video, contentUrl: 'https://example.test/lesson' },
    LINK_ITEM,
  ];
  const ids = [];
  for (const [position, item] of specs.entries()) {
    ids.push(await seedItem(t.db, module, position, item));
  }
  const saved = await saveCourseModules(t.db, author, {
    courseId,
    revision: 0,
    modules: [
      {
        id: module.id,
        title: 'Part',
        items: [{ title: 'Kept', description: null, content: LINK_CONTENT }],
      },
    ],
  });
  expect(saved.status).toBe('saved');
  const page = await listRemovedItems(t.db, {
    organisationId: org,
    courseId,
    limit: 10,
  });
  expect(page?.items.map(({ id }) => id).sort()).toEqual([...ids].sort());
  for (const itemId of ids) {
    const before = await read(itemId);
    const { removal, ...content } = before;
    expect(content.moduleId).toBeNull();
    const answer = await restoreItem(t.db, author, {
      courseId,
      itemId,
      removal,
    });
    expect(answer.status).toBe('restored');
    expect(await read(itemId)).toMatchObject({
      ...content,
      moduleId: module.id,
      removedAt: null,
    });
  }
});
