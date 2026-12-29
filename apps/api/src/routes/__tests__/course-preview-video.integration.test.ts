import { Readable } from 'node:stream';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Captions, ItemLaunchResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCaptions, seedCourse, seedCourseFile } from '@open-lms/db/testing';
import { changedIn, everyRow } from '../../__tests__/every-row.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { STRETCH_BYTES } from '../../videos/range.js';

const { roleAssignments, videos } = schema;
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

/** A draft that plays an uploaded file with captions. */
async function draftWithFile() {
  const courseId = await seedCourse(w.db, w.org, { published: false });
  const { id: videoId, storageKey } = await seedCourseFile(w.db, w.org, courseId);
  await w.db.update(videos).set({ byteSize: FILE.length }).where(eq(videos.id, videoId));
  const contentType = 'application/octet-stream';
  await store.put(storageKey, Readable.from([FILE]), { length: FILE.length, contentType });
  const vtt = await seedCaptions(w.db, w.org, videoId);
  return { courseId, videoId, vtt, at: `/courses/${courseId}/preview/items/${courseId}` };
}

const load = (path: string, { token }: Actor, range: string) =>
  request(w.server)
    .get(path)
    .set('authorization', `Bearer ${token}`)
    .set('range', range)
    .buffer(true);

describe('an uploaded video in the preview', () => {
  it('plays with its captions and writes nothing', async () => {
    const { at, videoId, vtt } = await draftWithFile();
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

  it('has an address that is of no use to anybody else', async () => {
    const { at } = await draftWithFile();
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
    const { at } = await draftWithFile();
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
    const { at, courseId } = await draftWithFile();
    const opened = ItemLaunchResponse.parse((await author.call('post', `${at}/open`)).body);
    const address = opened.playback?.url ?? 'none';
    const { get } = store;
    const reads = vi.spyOn(store, 'get').mockImplementation(async (...asked) => {
      await seedCourseFile(w.db, w.org, courseId);
      return get(...asked);
    });

    await expect(load(address, author, 'bytes=0-')).rejects.toThrow();
    expect(reads).toHaveBeenCalledTimes(1);

    expect((await author.call('get', address)).status).toBe(404);
    const again = ItemLaunchResponse.parse((await author.call('post', `${at}/open`)).body);
    expect(again.playback?.videoId).not.toBe(opened.playback?.videoId);
    expect(again.playback?.url).not.toBe(address);
  });

  it('has no file and no captions to give for a lesson without them', async () => {
    const link = await seedCourse(w.db, w.org, { published: false });
    const at = `/courses/${link}/preview/items/${link}`;

    expect((await author.call('get', `${at}/video`)).status).toBe(404);
    expect((await author.call('get', `${at}/captions/en`)).status).toBe(404);
    const { at: played } = await draftWithFile();
    expect((await author.call('get', `${played}/captions/de`)).status).toBe(404);
  });
});
