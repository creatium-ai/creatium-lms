import { schema } from '@open-lms/db';
import { seedCourse, seedVideo } from '@open-lms/db/testing';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { sweepVideos } from '../../videos/sweep.js';

// The API stops, or storage takes very long, while an upload is being begun.

const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const DAY = 24 * 60 * 60 * 1000;
const { videos } = schema;

const store = memoryMediaStore();
let w: World;
let author: Actor;
let courseId: string;

beforeAll(async () => {
  w = await openWorld({ media: store });
  author = await w.actor(['author']);
});
beforeEach(async () => {
  courseId = await seedCourse(w.db, w.org, EMPTY);
});
afterEach(() => void vi.restoreAllMocks());
afterAll(() => w.close());

const start = () =>
  author.call('post', `/courses/${courseId}/video-uploads`, { fileName: 'a.mp4', byteSize: 10 });
const sixMinutesLater = () =>
  w.db
    .update(videos)
    .set({ createdAt: sql`${videos.createdAt} - interval '6 minutes'` })
    .where(eq(videos.courseId, courseId));
const rows = () => w.db.$count(videos, eq(videos.courseId, courseId));
const sweep = (now?: number) => sweepVideos(w.db, store, () => undefined, now);

/** Storage begins the upload, and the API that asked for it is gone before it hears of that. */
async function stoppedWhileBeginning(): Promise<void> {
  const { storageKey } = await seedVideo(w.db, w.org, courseId);
  await store.start(storageKey);
}

it('gives the places back that a stopped API took, and removes what it left', async () => {
  for (let n = 0; n < 3; n += 1) {
    await stoppedWhileBeginning();
  }
  expect((await start()).status).toBe(409);
  const listed = await author.call('get', `/courses/${courseId}/video-uploads`);
  expect(listed.body).toEqual({ items: [] });

  await sixMinutesLater();
  expect((await start()).status).toBe(201);
  await sweep();
  expect(await rows()).toBe(1);
  expect(store.uploads.size).toBe(4);
  await sweep(Date.now() + DAY + 1000);
  expect(store.uploads.size).toBe(1);
});

it.each([
  ['the sweep has removed it', true],
  ['its time is over', false],
])('gives up an upload that storage begins after %s', async (_when, swept) => {
  const before = store.uploads.size;
  const { start: begin } = store;
  vi.spyOn(store, 'start').mockImplementationOnce(async (key) => {
    await sixMinutesLater();
    if (swept) {
      await sweep();
    }
    return begin(key);
  });
  const late = await start();
  expect(late.status).toBe(404);
  expect(late.body).toMatchObject({ error: { message: expect.stringMatching(/Start it again/) } });
  expect(store.uploads.size).toBe(before);
  await sweep();
  expect(await rows()).toBe(0);
});
