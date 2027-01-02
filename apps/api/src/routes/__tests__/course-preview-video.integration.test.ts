import { Readable } from 'node:stream';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CAPTIONS_MEDIA_TYPE,
  Captions,
  CaptionsList,
  ItemLaunchResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  fileItem,
  READY,
  seedCaptions,
  seedCourse,
  seedCourseFile,
  seedItem,
  seedModule,
  seedVideo,
} from '@open-lms/db/testing';
import { changedIn, everyRow } from '../../__tests__/every-row.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { STRETCH_BYTES } from '../../videos/range.js';

const { courseItems, roleAssignments, videos } = schema;
const FILE = Buffer.alloc(2 * STRETCH_BYTES + 1000, 'video-bytes-');

const store = memoryMediaStore();
let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld({ media: store });
  author = await w.actor(['author']);
  // The first request after a sign-in may keep the roles that came with it, whatever it asks for.
  await author.call('get', '/me');
});
afterEach(() => void vi.restoreAllMocks());
afterAll(() => w.close());

/** Puts the bytes of a video where they belong, and captions beside it. */
async function stored({ id: videoId, storageKey }: { id: string; storageKey: string }) {
  await w.db.update(videos).set({ byteSize: FILE.length }).where(eq(videos.id, videoId));
  const contentType = 'application/octet-stream';
  await store.put(storageKey, Readable.from([FILE]), { length: FILE.length, contentType });
  return { videoId, vtt: await seedCaptions(w.db, w.org, videoId) };
}

/** A draft that plays an uploaded file with captions. `replace` puts another file in its place. */
async function draftWithFile() {
  const courseId = await seedCourse(w.db, w.org, { published: false });
  const replace = () => seedCourseFile(w.db, w.org, courseId);
  const file = await stored(await replace());
  return { ...file, at: `/courses/${courseId}/preview/items/${courseId}`, replace };
}

/** The same in a lesson of a course that is made of modules. */
async function lessonWithFile() {
  const nothing = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
  const courseId = await seedCourse(w.db, w.org, { ...nothing, published: false });
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const newFile = () => seedVideo(w.db, w.org, courseId, READY);
  const file = await stored(await newFile());
  const itemId = await seedItem(w.db, module, 0, fileItem(file.videoId));
  const replace = async () => {
    const { id: videoId } = await newFile();
    await w.db.update(courseItems).set({ videoId }).where(eq(courseItems.id, itemId));
  };
  return { ...file, at: `/courses/${courseId}/preview/items/${itemId}`, replace };
}

const load = (path: string, { token }: Actor, range: string) =>
  request(w.server)
    .get(path)
    .set('authorization', `Bearer ${token}`)
    .set('range', range)
    .buffer(true);

describe.each([
  { place: 'as the whole course', seeded: draftWithFile },
  { place: 'in a module', seeded: lessonWithFile },
])('an uploaded video in the preview, $place', ({ seeded }) => {
  it('plays with its captions and writes nothing', async () => {
    const { at, videoId, vtt } = await seeded();
    const before = await everyRow(w);

    const opened = ItemLaunchResponse.parse((await author.call('post', `${at}/open`)).body);
    const part = await load(opened.playback?.url ?? 'none', author, 'bytes=12-23');
    const words = Captions.parse((await author.call('get', `${at}/captions/en`)).body);

    expect(opened.content).toMatchObject({ kind: 'video', file: { videoId } });
    expect(opened.playback).toMatchObject({ videoId, contentType: 'video/mp4', captions: ['en'] });
    expect([part.status, (part.body as Buffer).toString()]).toEqual([206, 'video-bytes-']);
    expect(words).toEqual({ language: 'en', vtt });
    expect(changedIn(before, await everyRow(w))).toEqual([]);
  });

  it('changes the caption revision when the preview reopens the same video', async () => {
    const { at, videoId, vtt } = await seeded();
    const open = async () =>
      ItemLaunchResponse.parse((await author.call('post', `${at}/open`)).body);
    const before = await open();
    expect(before.playback?.captionSavedAt?.en).toBeTruthy();
    const upload = await author.upload(
      `/videos/${videoId}/captions/en`,
      Buffer.from(vtt.trimEnd() + ' again\n'),
      CAPTIONS_MEDIA_TYPE,
    );
    const { savedAt } = CaptionsList.parse(upload.body);
    expect(savedAt.en).not.toBe(before.playback?.captionSavedAt?.en);
    expect((await open()).playback).toMatchObject({ videoId, captionSavedAt: savedAt });
  });

  it('has an address that is of no use to anybody else', async () => {
    const { at } = await seeded();
    const learner = await w.actor();
    const stranger = await w.actor(['author'], w.otherOrg);
    const statusFor = async (path: string, status: number, as?: Actor) => {
      const got = await (as ? as.call('get', path) : request(w.server).get(path));
      expect([path, got.status]).toEqual([path, status]);
    };

    for (const path of [`${at}/video`, `${at}/captions/en`]) {
      await statusFor(path, 401);
      await statusFor(path, 403, learner);
      await statusFor(path, 404, stranger);
    }
  });

  it('stops half way once the author may not change courses any more', async () => {
    const { at } = await seeded();
    const former = await w.actor(['author']);
    const { get } = store;
    const reads = vi.spyOn(store, 'get').mockImplementation(async (...asked) => {
      await w.db.delete(roleAssignments).where(eq(roleAssignments.userId, former.id));
      return get(...asked);
    });

    await expect(load(`${at}/video`, former, 'bytes=0-')).rejects.toThrow();

    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('ends when another file takes its place, and does not go on in the middle of that one', async () => {
    const { at, replace } = await seeded();
    const opened = ItemLaunchResponse.parse((await author.call('post', `${at}/open`)).body);
    const address = opened.playback?.url ?? 'none';
    const { get } = store;
    const reads = vi.spyOn(store, 'get').mockImplementation(async (...asked) => {
      await replace();
      return get(...asked);
    });

    await expect(load(address, author, 'bytes=0-')).rejects.toThrow();
    expect(reads).toHaveBeenCalledTimes(1);

    expect((await author.call('get', address)).status).toBe(404);
    const again = ItemLaunchResponse.parse((await author.call('post', `${at}/open`)).body);
    expect(again.playback?.videoId).not.toBe(opened.playback?.videoId);
    expect(again.playback?.url).not.toBe(address);
  });

  it('has no captions to give in a language without them', async () => {
    const { at } = await seeded();
    expect((await author.call('get', `${at}/captions/de`)).status).toBe(404);
  });
});

it('has no file and no captions to give for a lesson without them', async () => {
  const link = await seedCourse(w.db, w.org, { published: false });
  const at = `/courses/${link}/preview/items/${link}`;

  expect((await author.call('get', `${at}/video`)).status).toBe(404);
  expect((await author.call('get', `${at}/captions/en`)).status).toBe(404);
});
