import { schema } from '@open-lms/db';
import { eq, sql } from 'drizzle-orm';
import { Course, ErrorBody } from '@open-lms/contracts';
import { seedCourse, stored } from '@open-lms/db/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { mp4 } from '../../videos/probe/__tests__/media-bytes.js';

// A video is sent to a draft while somebody else publishes the course.

const FILM = mp4();
const store = memoryMediaStore();
let w: World;
let author: Actor;
let other: Actor;
let courseId: string;
let uploadId: string;

beforeAll(async () => {
  w = await openWorld({ media: store });
  [author, other] = [await w.actor(['author']), await w.actor(['author'])];
});
beforeEach(async () => {
  courseId = await seedCourse(w.db, w.org, { published: false });
  const upload = { fileName: 'a.mp4', byteSize: FILM.length };
  const started = await author.call('post', `/courses/${courseId}/video-uploads`, upload);
  ({ uploadId } = started.body as { uploadId: string });
  await author.upload(`/video-uploads/${uploadId}/parts/1`, FILM, 'application/octet-stream');
});
afterEach(() => void vi.restoreAllMocks());
afterAll(() => w.close());

const complete = (query = '') => author.call('post', `/video-uploads/${uploadId}/complete${query}`);
const publish = async () =>
  expect((await other.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
const videoNow = async () => (await stored.course(w.db, courseId)).videoId;

describe('completing a video for a course that was a draft on the page', () => {
  it('says 409 at wasPublished once it is published, also when that answer was lost', async () => {
    await publish();
    for (const res of [
      await complete('?wasPublished=false'),
      await complete('?wasPublished=false'),
    ]) {
      expect(res.status).toBe(409);
      const { error } = ErrorBody.parse(res.body);
      expect(error.code).toBe('conflict');
      expect(error.details?.map(({ path }) => path)).toEqual(['wasPublished']);
    }
    expect(await videoNow()).toBeNull();
  });

  it('keeps the file, and puts it in at the second press without taking it again', async () => {
    await publish();
    await complete('?wasPublished=false');
    const kept = await author.call('get', `/video-uploads/${uploadId}`);
    expect(kept.body).toMatchObject({ state: 'uploading', receivedParts: [1] });

    const putPart = vi.spyOn(store, 'putPart');
    const res = await complete('?wasPublished=true');
    expect(res.status).toBe(200);
    expect(Course.parse(res.body)).toMatchObject({ published: true, content: { kind: 'video' } });
    expect(await videoNow()).toBe(uploadId);
    expect(putPart).not.toHaveBeenCalled();
  });

  it('answers the course when it went in first, the answer was lost and then it was published', async () => {
    expect((await complete('?wasPublished=false')).status).toBe(200);
    await publish();
    expect((await complete('?wasPublished=false')).status).toBe(200);
    expect(await videoNow()).toBe(uploadId);
  });
});

describe('completing a video', () => {
  it('goes on as before for a caller that does not say what it saw', async () => {
    await publish();
    expect((await complete()).status).toBe(200);
  });

  it.each(['?wasPublished=no', '?published=false'])(
    'refuses %s with 400, and leaves the upload as it is',
    async (query) => {
      expect((await complete(query)).status).toBe(400);
      expect(await videoNow()).toBeNull();
      expect((await complete()).status).toBe(200);
    },
  );
});

function gateSizeRead(result: 'success' | 'temporary_failure' | 'invalid_bytes' = 'success') {
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const read = store.sizeOf;
  return {
    entered: entered.promise,
    release: () => release.resolve(),
    read: async (key: string) => {
      entered.resolve();
      await release.promise;
      if (result === 'temporary_failure') {
        throw new Error('Synthetic storage outage');
      }
      const length = await read(key);
      return result === 'invalid_bytes' && length !== undefined ? length + 1 : length;
    },
  };
}

it.each(['success', 'temporary_failure', 'invalid_bytes'] as const)(
  'lets the new owner finish after the original completion resumes with %s',
  async (result) => {
    const first = gateSizeRead(result);
    const next = gateSizeRead();
    vi.spyOn(store, 'sizeOf').mockImplementationOnce(first.read).mockImplementationOnce(next.read);
    const removed = vi.spyOn(store, 'deletePrefix');
    const videos = schema.videos;
    const condition = eq(videos.id, uploadId);
    const row = async () => (await w.db.select().from(videos).where(condition))[0];
    const old = Promise.resolve(complete());
    let replacement: typeof old | undefined;
    try {
      expect(
        await Promise.race([old.then(() => 'answered'), first.entered.then(() => 'entered')]),
      ).toBe('entered');
      await w.db
        .update(videos)
        .set({ expiresAt: sql`now() + interval '23 hours 49 minutes'` })
        .where(condition);
      replacement = Promise.resolve(complete());
      expect(
        await Promise.race([
          replacement.then(() => 'answered'),
          next.entered.then(() => 'entered'),
        ]),
      ).toBe('entered');
      const current = await row();

      first.release();
      const stale = await old;
      expect(await row()).toMatchObject({ state: 'completing', expiresAt: current.expiresAt });
      expect(await videoNow()).toBeNull();
      expect(stale.status).toBe(result === 'temporary_failure' ? 503 : 404);
      expect(removed).not.toHaveBeenCalled();

      next.release();
      expect((await replacement).status).toBe(200);
      expect(await videoNow()).toBe(uploadId);
      expect(await row()).toMatchObject({ state: 'ready' });
      expect((await complete()).status).toBe(200);
      expect(removed).not.toHaveBeenCalled();
    } finally {
      first.release();
      next.release();
      await Promise.allSettled([old, replacement]);
    }
  },
);
