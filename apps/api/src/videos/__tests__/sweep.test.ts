import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { grantPlayback, launchCourse, schema } from '@open-lms/db';
import {
  expire,
  openTestDb,
  READY,
  seedCourse,
  seedCourseFile,
  seedFileEnrolment,
  seedOrganisation,
  seedVideo,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { Readable } from 'node:stream';
import { type LogEntry } from '../../http/request-context.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { sweepVideos } from '../sweep.js';

const DAY = 24 * 60 * 60 * 1000;

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const rowOf = async (id: string) =>
  (await t.db.select().from(schema.videos).where(eq(schema.videos.id, id)))[0];
const bytes = { length: 1, contentType: 'video/mp4' };

it('removes unwanted files and uploads from storage and the database, and nothing else', async () => {
  const store = memoryMediaStore();
  const courseId = await seedCourse(t.db, org, { published: false });
  const playing = await seedCourseFile(t.db, org, courseId);
  const replaced = await seedVideo(t.db, org, courseId, READY);
  for (const { storageKey } of [playing, replaced]) {
    await store.put(storageKey, Readable.from([Buffer.from('v')]), bytes);
  }
  const open = await seedVideo(t.db, org, courseId, {
    storageUploadId: await store.start('videos/o'),
  });
  const stale = await seedVideo(t.db, org, courseId, {
    storageUploadId: await store.start('videos/s'),
  });
  await expire(t.db, stale.id);
  const stray = await store.start('videos/stray');

  await sweepVideos(t.db, store, () => undefined);
  expect(store.keys()).toEqual([playing.storageKey]);
  expect([...store.uploads.keys()]).toEqual([open.storageUploadId, stray]);
  expect([await rowOf(replaced.id), await rowOf(stale.id)]).toEqual([undefined, undefined]);
  expect((await rowOf(playing.id)).state).toBe('ready');

  await sweepVideos(t.db, store, () => undefined, Date.now() + DAY + 1000);
  expect([...store.uploads.keys()]).toEqual([open.storageUploadId]);
});

it('goes on with the other steps when storage cannot list its uploads', async () => {
  const store = memoryMediaStore();
  store.openUploads = () => Promise.reject(new Error('timed out'));
  const enrolment = await seedFileEnrolment(t.db, org);
  const launched = await launchCourse(t.db, enrolment);
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  const request = { ...enrolment, attemptId: launched.attempt.id, launchId: launched.launchId };
  await grantPlayback(t.db, request);
  await t.db.update(schema.videoPlaybackGrants).set({ expiresAt: new Date(0) });
  const lines: LogEntry[] = [];
  await sweepVideos(t.db, store, (line) => lines.push(line));
  expect(lines).toContainEqual(expect.objectContaining({ step: 'uploads', error: 'timed out' }));
  expect(await t.db.select().from(schema.videoPlaybackGrants)).toEqual([]);
});

it('keeps the record of a file storage would not remove, and tries again', async () => {
  const store = memoryMediaStore();
  const replaced = await seedVideo(t.db, org, null, READY);
  const { deletePrefix } = store;
  store.deletePrefix = () => Promise.reject(new Error('connection reset'));
  const lines: LogEntry[] = [];
  await sweepVideos(t.db, store, (line) => lines.push(line));
  expect(lines[0]).toMatchObject({
    level: 'error',
    videoId: replaced.id,
    error: 'connection reset',
  });
  expect((await rowOf(replaced.id)).state).toBe('deleting');
  store.deletePrefix = deletePrefix;
  await sweepVideos(t.db, store, () => undefined);
  expect(await rowOf(replaced.id)).toBeUndefined();
});

it('leaves a closed company’s files and unfinished uploads in place', async () => {
  const store = memoryMediaStore();
  const closed = await seedOrganisation(t.db);
  const open = await seedOrganisation(t.db);
  const kept = await seedVideo(t.db, closed, null, READY);
  const removed = await seedVideo(t.db, open, null, READY);
  const upload = await store.start('videos/' + closed + '/unfinished');
  await store.start('videos/' + open + '/unfinished');
  await t.db
    .update(schema.organisations)
    .set({ closedAt: new Date() })
    .where(eq(schema.organisations.id, closed));
  await sweepVideos(t.db, store, () => undefined, Date.now() + DAY + 1000);
  expect(await rowOf(kept.id)).toMatchObject({ state: 'ready' });
  expect(await rowOf(removed.id)).toBeUndefined();
  expect([...store.uploads.keys()]).toEqual([upload]);
});

it('rechecks each claimed file when a company closes during a sweep', async () => {
  const store = memoryMediaStore();
  const files = [
    await seedVideo(t.db, await seedOrganisation(t.db), null, READY),
    await seedVideo(t.db, await seedOrganisation(t.db), null, READY),
  ];
  for (const file of files) {
    await store.put(file.storageKey, Readable.from([Buffer.from('v')]), bytes);
  }
  // UPDATE RETURNING can deliver either file first. Close the other company as it is removed.
  const { deletePrefix } = store;
  let kept = files[0];
  store.deletePrefix = async (key) => {
    store.deletePrefix = deletePrefix;
    kept = files[0].storageKey === key ? files[1] : files[0];
    await t.db
      .update(schema.organisations)
      .set({ closedAt: new Date() })
      .where(eq(schema.organisations.id, kept.organisationId));
    await deletePrefix(key);
  };
  await sweepVideos(t.db, store, () => undefined);
  expect(store.keys()).toEqual([kept.storageKey]);
  expect(await rowOf(kept.id)).toMatchObject({ state: 'deleting' });
});

it('rechecks the owner of each stray upload before aborting it', async () => {
  const store = memoryMediaStore();
  const open = await seedOrganisation(t.db);
  const closing = await seedOrganisation(t.db);
  const first = await store.start(`videos/${open}/first`);
  const kept = await store.start(`videos/${closing}/second`);
  await store.start(`videos/${open}/third`);
  const { abort } = store;
  store.abort = async (key, id) => {
    if (id === first) {
      await t.db
        .update(schema.organisations)
        .set({ closedAt: new Date() })
        .where(eq(schema.organisations.id, closing));
    }
    await abort(key, id);
  };
  await sweepVideos(t.db, store, () => undefined, Date.now() + DAY + 1000);
  expect([...store.uploads.keys()]).toEqual([kept]);
});

it('puts a file storage will not remove behind the others, so fifty such never hold them up', async () => {
  const store = memoryMediaStore();
  const refused = new Set<string>();
  for (let at = 0; at < 50; at += 1) {
    refused.add((await seedVideo(t.db, org, null, READY)).storageKey);
  }
  const later = await seedVideo(t.db, org, null, READY);
  // As one that was canceled lately: its upload time is not over, and it is to go all the same.
  const canceled = await seedVideo(t.db, org, null, {
    state: 'deleting',
    expiresAt: new Date(Date.now() + DAY / 24),
  });
  store.deletePrefix = (key) =>
    refused.has(key) ? Promise.reject(new Error('denied')) : Promise.resolve();

  await sweepVideos(t.db, store, () => undefined);
  await sweepVideos(t.db, store, () => undefined);

  expect([await rowOf(later.id), await rowOf(canceled.id)]).toEqual([undefined, undefined]);
});

it('says which upload storage will not abort, and goes on with the ones after it', async () => {
  const store = memoryMediaStore();
  const first = await store.start(`videos/${org}/first`);
  await store.start(`videos/${org}/second`);
  const { abort } = store;
  store.abort = (key, id) => (id === first ? Promise.reject(new Error('denied')) : abort(key, id));
  const lines: LogEntry[] = [];

  await sweepVideos(t.db, store, (line) => lines.push(line), Date.now() + DAY + 1000);

  expect([...store.uploads.keys()]).toEqual([first]);
  expect(lines).toContainEqual(
    expect.objectContaining({ level: 'error', uploadId: first, error: 'denied' }),
  );
});
