import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { fileItem, READY, seedCaptions, seedVideo } from '../../__tests__/video-seeds.js';
import { auditEvents, videoCaptions } from '../../schema.js';
import { captionsSavedAt } from '../captions-seen.js';
import { listCaptions, removeCaptions, saveCaptions } from '../captions.js';

const MOST = 2;
const NOTHING = null;
const LONG_AGO = new Date('2026-01-01T00:00:00.000Z');

let t: OpenTestDb;
let org: string;
let videoId: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  videoId = (await seedVideo(t.db, org, null, READY)).id;
});
afterAll(() => t.close());

const save = (vtt: string, seen?: Date | null, language = 'en') =>
  saveCaptions(t.db, unnamed(org), { videoId, language, vtt, seen }, MOST);
const remove = (seen?: Date | null, by = org) =>
  removeCaptions(t.db, unnamed(by), { videoId, language: 'en', seen });
const now = async () => (await captionsSavedAt(t.db, videoId)).en;
const words = async () => {
  const rows = await t.db.select().from(videoCaptions).where(eq(videoCaptions.videoId, videoId));
  return rows.map(({ vtt }) => vtt);
};
const records = async () => {
  const rows = await t.db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.targetId, videoId))
    .orderBy(auditEvents.createdAt);
  return rows.map(({ action }) => action);
};

describe('captions that are not as the sender saw them', () => {
  it.each<[string, Date | null]>([
    ['none', NOTHING],
    ['others', LONG_AGO],
  ])('stay, with their record, when the sender saw %s', async (_, seen) => {
    await save('theirs');
    expect(await save('ours', seen)).toBe('moved');
    expect(await remove(seen)).toBe('moved');
    expect(await words()).toEqual(['theirs']);
    expect(await records()).toEqual(['video_captions.added']);
  });

  it('are not put back when they were removed meanwhile', async () => {
    expect(await save('ours', LONG_AGO)).toBe('moved');
    expect(await words()).toEqual([]);
  });

  it('are refused even when no language more fits', async () => {
    await save('theirs');
    await save('andere', undefined, 'de');
    expect(await save('ours', NOTHING)).toBe('moved');
  });
});

describe('captions that are as the sender saw them', () => {
  it('are added, replaced and removed', async () => {
    expect(await save('first', NOTHING)).toBe('saved');
    expect(await save('second', await now())).toBe('saved');
    expect(await words()).toEqual(['second']);
    expect(await remove(await now())).toBe(true);
    expect(await words()).toEqual([]);
  });

  it('get a later time with each save, so that two in one moment are told apart', async () => {
    await save('first');
    const ahead = new Date(Date.now() + 60_000);
    await t.db.update(videoCaptions).set({ updatedAt: ahead });
    expect(await save('second', ahead)).toBe('saved');
    expect((await now())?.getTime()).toBeGreaterThan(ahead.getTime());
    expect(await save('third', ahead)).toBe('moved');
    expect(await words()).toEqual(['second']);
  });

  it('are told by a time of their own for each language', async () => {
    await save('first');
    const before = await captionsSavedAt(t.db, videoId);
    await save('erste', undefined, 'de');
    expect(await captionsSavedAt(t.db, videoId)).toEqual({ ...before, de: expect.any(Date) });
  });

  it('are compared with those of the same language only', async () => {
    await save('first');
    await t.db.update(videoCaptions).set({ updatedAt: LONG_AGO });
    await save('erste', undefined, 'de');
    expect(await save('zweite', LONG_AGO, 'de')).toBe('moved');
    expect(await save('second', LONG_AGO)).toBe('saved');
  });
});

describe('a request that comes again after its answer was lost', () => {
  it('is done, and recorded once', async () => {
    await save('ours', NOTHING);
    const seen = await now();
    expect(await save('ours', NOTHING)).toBe('saved');
    expect(await now()).toEqual(seen);
    expect([await remove(seen), await remove(seen)]).toEqual([true, true]);
    expect(await records()).toEqual(['video_captions.added', 'video_captions.removed']);
  });
});

it('compares those of a video that lessons play, and one save is for every lesson with it', async () => {
  await seedInModules(t.db, org, [fileItem(videoId), fileItem(videoId)]);
  expect(await save('first', NOTHING)).toBe('saved');
  const seen = await now();
  expect(await save('second', seen)).toBe('saved');
  expect(await save('late', seen)).toBe('moved');
  expect(await remove(seen)).toBe('moved');
  expect(await words()).toEqual(['second']);
});

it('compares nothing for a sender who does not say what they saw', async () => {
  await save('theirs');
  expect(await save('ours')).toBe('saved');
  expect([await remove(), await remove()]).toEqual([true, false]);
});

it('tells nobody of another company whether there are captions', async () => {
  const other = await seedOrganisation(t.db);
  await seedCaptions(t.db, org, videoId);
  expect([await remove(NOTHING, other), await remove(LONG_AGO, other)]).toEqual([false, false]);
  expect(await listCaptions(t.db, { organisationId: org, videoId })).toEqual(['en']);
});
