import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  hideItem,
  seedInModules,
  setHidden,
  setOpening,
} from '../../__tests__/course-item-seeds.js';
import { ageAttempt, seedEnrolment, unnamed } from '../../__tests__/course-seeds.js';
import { VIDEO_ITEM } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import {
  fileItem,
  READY,
  seedCaptions,
  seedFileEnrolment,
  seedVideo,
} from '../../__tests__/video-seeds.js';
import { removeEnrolment } from '../../courses/enrolments.js';
import { launchItem } from '../../courses/items/launch.js';
import { reportProgress } from '../../courses/progress.js';
import * as schema from '../../schema.js';
import { captionsFor } from '../captions.js';
import { grantPlayback, mediaFor } from '../playback.js';
import { previewFor } from '../preview.js';

const { courseItems, courses } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(() => t.close());

/** Someone in a course of two uploaded videos, a third at an address, and none of the first open. */
async function twoFiles() {
  const first = await seedVideo(t.db, org, null, READY);
  const second = await seedVideo(t.db, org, null, READY);
  const who = await seedInModules(t.db, org, [fileItem(first.id), fileItem(second.id), VIDEO_ITEM]);
  return { who, files: [first, second] };
}
type Who = Awaited<ReturnType<typeof seedInModules>>;

async function opened(who: Who, itemId: string) {
  const launched = await launchItem(t.db, { ...who, itemId });
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  const { organisationId, userId } = who;
  const attemptId = launched.attempt.id;
  return { organisationId, userId, attemptId, launchId: launched.launchId };
}
async function playing(who: Who, itemId: string) {
  const request = await opened(who, itemId);
  const granted = await grantPlayback(t.db, request);
  if (granted.status !== 'granted') {
    throw new Error(granted.status);
  }
  return { request, granted };
}

describe('playing an item with an uploaded file', () => {
  it('gives the file of that item, never of another', async () => {
    const { who, files } = await twoFiles();
    for (const [at, file] of files.entries()) {
      const { granted } = await playing(who, who.items[at]);
      expect(granted.videoId).toBe(file.id);
      expect(granted.events).toEqual([]);
      expect((await mediaFor(t.db, granted.token))?.storageKey).toBe(file.storageKey);
    }
  });

  it('gives none for an item at an address', async () => {
    const { who } = await twoFiles();
    const request = await opened(who, who.items[2]);
    expect(await grantPlayback(t.db, request)).toEqual({ status: 'no_file' });
  });

  it('counts what was watched, and finishes the item', async () => {
    const { who } = await twoFiles();
    const { request } = await playing(who, who.items[0]);
    let attempt;
    for (let watchedSeconds = 90; watchedSeconds <= 540; watchedSeconds += 90) {
      await ageAttempt(t.db, request.attemptId, 90);
      const report = { ...request, watchedSeconds, positionSeconds: watchedSeconds };
      const result = await reportProgress(t.db, report);
      attempt = result.status === 'ok' ? result.attempt : undefined;
    }
    expect(attempt?.completedAt).toBeInstanceOf(Date);
  });

  it('stops for the old file once another took its place, and starts over in the new one', async () => {
    const { who } = await twoFiles();
    const { request, granted } = await playing(who, who.items[0]);
    const next = await seedVideo(t.db, org, who.courseId, READY);
    const isIt = eq(courseItems.id, who.items[0]);
    await t.db.update(courseItems).set({ videoId: next.id }).where(isIt);
    expect(await mediaFor(t.db, granted.token)).toBeUndefined();

    await ageAttempt(t.db, request.attemptId, 90);
    const report = { ...request, watchedSeconds: 60, positionSeconds: 60 };
    expect(await reportProgress(t.db, report)).toMatchObject({ attempt: { progress: 0 } });
    const again = await grantPlayback(t.db, request);
    expect(again).toMatchObject({ videoId: next.id, events: [{ type: 'video_replaced' }] });
  });

  it.each([
    'item taken out',
    'item hidden',
    'item closed',
    'enrolment removed',
    'course unpublished',
  ])('stops once %s', async (what) => {
    const { who } = await twoFiles();
    const { request, granted } = await playing(who, who.items[0]);
    if (what === 'item taken out') {
      await hideItem(t.db, who.items[0]);
    }
    if (what === 'item hidden') {
      await setHidden(t.db, who.items[0]);
    }
    if (what === 'item closed') {
      await setOpening(t.db, who.items[0], { opensAfterDays: 1 });
    }
    if (what === 'enrolment removed') {
      await removeEnrolment(t.db, who);
    }
    if (what === 'course unpublished') {
      const isIt = eq(courses.id, who.courseId);
      await t.db.update(courses).set({ published: false }).where(isIt);
    }
    expect(await mediaFor(t.db, granted.token)).toBeUndefined();
    const status = {
      'item taken out': 'item_not_found',
      'item hidden': 'item_not_found',
      'item closed': 'item_not_found',
      'enrolment removed': 'not_enrolled',
      'course unpublished': 'not_published',
    }[what];
    expect(await grantPlayback(t.db, request)).toEqual({ status });
  });
});

describe('before an item is opened', () => {
  it('shows a picture of its file to whoever has the course', async () => {
    const { who, files } = await twoFiles();
    const stranger = await seedEnrolment(t.db, org);
    const preview = (itemId: string | undefined, userId = who.userId) =>
      previewFor(t.db, { organisationId: org, userId, courseId: who.courseId, itemId });
    expect((await preview(who.items[1]))?.storageKey).toBe(files[1].storageKey);
    expect(await preview(who.items[2])).toBeUndefined();
    expect(await preview(undefined)).toBeUndefined();
    expect(await preview(who.items[1], stranger.userId)).toBeUndefined();
    await hideItem(t.db, who.items[1]);
    expect(await preview(who.items[1])).toBeUndefined();
  });

  it('shows that of a course without modules as its one item, and no item of another course', async () => {
    const whole = await seedFileEnrolment(t.db, org);
    const { who } = await twoFiles();
    const { organisationId, userId, courseId } = whole;
    const asked = { organisationId, userId, courseId };
    expect((await previewFor(t.db, { ...asked, itemId: courseId }))?.storageKey).toContain(
      whole.videoId,
    );
    expect(await previewFor(t.db, { ...asked, itemId: who.items[0] })).toBeUndefined();
  });

  it('gives the captions of its file to whoever has the course', async () => {
    const { who, files } = await twoFiles();
    const vtt = await seedCaptions(t.db, org, files[0].id);
    const stranger = await seedEnrolment(t.db, org);
    const asked = { ...unnamed(org), videoId: files[0].id, language: 'en' };
    expect(await captionsFor(t.db, { ...asked, userId: who.userId })).toBe(vtt);
    expect(await captionsFor(t.db, { ...asked, userId: stranger.userId })).toBeUndefined();
    await hideItem(t.db, who.items[0]);
    expect(await captionsFor(t.db, { ...asked, userId: who.userId })).toBeUndefined();
  });
});
