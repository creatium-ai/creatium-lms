import { Readable } from 'node:stream';
import { Course, CourseModules } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedItem, seedModule, stored } from '@open-lms/db/testing';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { mp4 } from '../../videos/probe/__tests__/media-bytes.js';
import { sweepVideos } from '../../videos/sweep.js';

// Someone completes the upload of a video while somebody else deletes its course.

const FILM = mp4();
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const { videos } = schema;

const store = memoryMediaStore();
let w: World;
let author: Actor;
let other: Actor;
let courseId: string;

beforeAll(async () => {
  w = await openWorld({ media: store });
  [author, other] = [await w.actor(['author']), await w.actor(['author'])];
});
beforeEach(async () => {
  courseId = await seedCourse(w.db, w.org, EMPTY);
});
afterEach(() => void vi.restoreAllMocks());
afterAll(() => w.close());

const complete = (uploadId: string, by = author) =>
  by.call('post', `/video-uploads/${uploadId}/complete`);
async function uploaded(by = author, place = ''): Promise<string> {
  const upload = { fileName: 'a.mp4', byteSize: FILM.length };
  const started = await by.call('post', `/courses/${courseId}${place}/video-uploads`, upload);
  const { uploadId } = started.body as { uploadId: string };
  const type = 'application/octet-stream';
  expect((await by.upload(`/video-uploads/${uploadId}/parts/1`, FILM, type)).status).toBe(200);
  return uploadId;
}
async function deletedAndRestored(): Promise<void> {
  expect((await other.call('delete', `/courses/${courseId}`)).status).toBe(200);
  expect((await other.call('post', `/deleted-courses/${courseId}/restore`)).status).toBe(200);
}
const sweep = () => sweepVideos(w.db, store, () => undefined);
/** The time in which a request may complete an upload goes by. */
const tenMinutesLater = (uploadId: string) =>
  w.db
    .update(videos)
    .set({ expiresAt: sql`${videos.expiresAt} - interval '10 minutes'` })
    .where(eq(videos.id, uploadId));
const isStored = (uploadId: string) => store.keys().some((key) => key.endsWith(uploadId));
/** Does `work` at the moment the parts are one file, which was not looked at yet. */
function onceJoined(work: () => Promise<unknown>) {
  const { sizeOf } = store;
  vi.spyOn(store, 'sizeOf').mockImplementationOnce(async (key) => {
    await work();
    return sizeOf(key);
  });
}

it('keeps the video that the course got after it was restored', async () => {
  const old = await uploaded();
  let added = '';
  onceJoined(async () => {
    await deletedAndRestored();
    added = await uploaded(other);
    expect((await complete(added, other)).status).toBe(200);
    await sweep();
    expect(isStored(old)).toBe(true);
  });
  const late = await complete(old);
  expect(late.status).toBe(404);
  expect(late.body).toMatchObject({ error: { message: expect.stringMatching(/given up/) } });
  expect((await stored.course(w.db, courseId)).videoId).toBe(added);
  expect((await complete(old)).status).toBe(404);

  await tenMinutesLater(old);
  await sweep();
  expect([isStored(old), isStored(added)]).toEqual([false, true]);
});

it('says so, too, when the file cannot be played', async () => {
  const old = await uploaded();
  onceJoined(async () => {
    await deletedAndRestored();
    const broken = Readable.from([Buffer.alloc(FILM.length)]);
    const key = store.keys().find((one) => one.endsWith(old)) ?? '';
    await store.put(key, broken, { length: FILM.length, contentType: 'video/mp4' });
  });
  expect((await complete(old)).status).toBe(404);
  const { body } = await author.call('get', `/courses/${courseId}`);
  expect(Course.parse(body).content).toBeNull();
});

/** Storage that joins the parts only after the sweep was there. */
function joinedAfterTheSweep(uploadId: string) {
  vi.spyOn(store, 'complete').mockImplementationOnce(async (key) => {
    await deletedAndRestored();
    await tenMinutesLater(uploadId);
    await sweep();
    expect(await w.db.$count(videos, eq(videos.id, uploadId))).toBe(0);
    await store.put(key, Readable.from([FILM]), { length: FILM.length, contentType: 'video/mp4' });
    return true;
  });
}

it('removes a file that storage wrote after the sweep was there', async () => {
  const old = await uploaded();
  joinedAfterTheSweep(old);
  expect((await complete(old)).status).toBe(404);
  expect(isStored(old)).toBe(false);
});

it('logs a file that is left behind, and gives the same answer', async () => {
  const old = await uploaded();
  joinedAfterTheSweep(old);
  const { deletePrefix } = store;
  // The first is the sweep's.
  vi.spyOn(store, 'deletePrefix')
    .mockImplementationOnce(deletePrefix)
    .mockRejectedValueOnce(new Error('connection reset'));
  expect((await complete(old)).status).toBe(404);
  expect(w.logLines()).toContainEqual(
    expect.objectContaining({
      msg: 'video file left behind',
      videoId: old,
      error: 'connection reset',
    }),
  );
});

describe('a video for a lesson', () => {
  let itemId: string;
  let places: string[];
  beforeEach(async () => {
    const module = await seedModule(w.db, { organisationId: w.org, courseId });
    itemId = await seedItem(w.db, module);
    places = [`/modules/${module.id}`, `/items/${itemId}`];
  });
  const itemsNow = async () => {
    const { body } = await author.call('get', `/courses/${courseId}/modules`);
    return CourseModules.parse(body).modules.flatMap(({ items }) => items);
  };

  it('is given up with its course, and does not come back with it', async () => {
    for (const place of places) {
      const old = await uploaded(author, place);
      onceJoined(deletedAndRestored);
      const late = await complete(old);
      expect(late.status).toBe(404);
      expect(late.body).toMatchObject({ error: { message: expect.stringMatching(/given up/) } });
      expect(await itemsNow()).toMatchObject([{ id: itemId, content: { kind: 'link' } }]);
      await tenMinutesLater(old);
      await sweep();
      expect(isStored(old)).toBe(false);
    }
  });

  it('leaves no file behind when storage wrote it after the sweep was there', async () => {
    for (const place of places) {
      const old = await uploaded(author, place);
      joinedAfterTheSweep(old);
      expect((await complete(old)).status).toBe(404);
      expect(isStored(old)).toBe(false);
    }
  });

  it('leaves no file behind, too, when its place is gone and the upload was ended', async () => {
    const old = await uploaded(author, places[1]);
    onceJoined(async () => {
      const { revision } = CourseModules.parse(
        (await other.call('get', `/courses/${courseId}/modules`)).body,
      );
      const modules = [{ title: 'Another', items: [] }];
      await other.call('put', `/courses/${courseId}/modules`, { revision, modules });
    });
    const late = await complete(old);
    expect(late.status).toBe(404);
    expect(late.body).toMatchObject({ error: { message: expect.stringMatching(/item/) } });
    await sweep();
    expect(isStored(old)).toBe(false);
  });
});
