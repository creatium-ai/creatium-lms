import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { launchItem, schema } from '@open-lms/db';
import {
  fileItem,
  openTestDb,
  READY,
  seedFileEnrolment,
  seedCourseFile,
  seedInModules,
  seedOrganisation,
  seedVideo,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { launchAnswer } from '../launch-answer.js';

const { courseItems } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

/** Someone at an uploaded video, and what puts another file in its place. */
const PLACES = {
  'a course': async () => {
    const who = await seedFileEnrolment(t.db, org);
    const replace = () => seedCourseFile(t.db, org, who.courseId);
    return { who, itemId: who.courseId, videoId: who.videoId, replace };
  },
  'an item': async () => {
    const { id: videoId } = await seedVideo(t.db, org, null, READY);
    const who = await seedInModules(t.db, org, [fileItem(videoId)]);
    const [itemId] = who.items;
    const replace = async () => {
      const { id } = await seedVideo(t.db, org, null, READY);
      await t.db.update(courseItems).set({ videoId: id }).where(eq(courseItems.id, itemId));
    };
    return { who, itemId, videoId, replace };
  },
};

it.each(Object.entries(PLACES))(
  'never tells of one file and plays another, when that of %s is replaced meanwhile',
  async (_, place) => {
    const { who, itemId, videoId, replace } = await place();
    const owner = { organisationId: org, userId: who.userId };
    const launch = async () => {
      const launched = await launchItem(t.db, { ...owner, courseId: who.courseId, itemId });
      if (launched.status !== 'launched') {
        throw new Error(launched.status);
      }
      return launched;
    };
    const answer = await launchAnswer(t.db, owner, await launch(), vi.fn());
    expect(answer).toMatchObject({ content: { file: { videoId } }, playback: { videoId } });

    const before = await launch();
    await replace();
    expect(await launchAnswer(t.db, owner, before, vi.fn())).toBeUndefined();
  },
);
