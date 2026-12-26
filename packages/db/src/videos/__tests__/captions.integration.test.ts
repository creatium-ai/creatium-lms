import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENDED, setEnd } from '../../__tests__/access-end.js';
import { seedCourse, unnamed, VIDEO_CONTENT } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import {
  MiB,
  READY,
  seedCaptions,
  seedCourseFile,
  seedFileEnrolment,
  seedVideo,
} from '../../__tests__/video-seeds.js';
import { readMovedPage } from '../../move/read.js';
import * as schema from '../../schema.js';
import { deleteCourse } from '../../courses/delete.js';
import { restoreCourse } from '../../courses/restore.js';
import { captionsFor, listCaptions, removeCaptions, saveCaptions } from '../captions.js';
import { forgetVideos } from '../sweep.js';

const { videoCaptions, videos } = schema;
const MOST = 2;

let t: OpenTestDb;
let org: string;
let videoId: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  ({ videoId } = await seedFileEnrolment(t.db, org));
  await t.db
    .update(videos)
    .set({ byteSize: MiB - 100 })
    .where(eq(videos.id, videoId));
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => t.close());

const save = (language: string, bytes: number, video = videoId) =>
  saveCaptions(t.db, unnamed(org), { videoId: video, language, vtt: 'a'.repeat(bytes) }, MOST);

describe('the captions of a video', () => {
  it('stops serving captions when access to the video ends', async () => {
    const enrolment = await seedFileEnrolment(t.db, org);
    const vtt = await seedCaptions(t.db, org, enrolment.videoId);
    const request = { ...enrolment, language: 'en' };
    expect(await captionsFor(t.db, request)).toBe(vtt);
    await setEnd(t.db, enrolment, ENDED);
    expect(await captionsFor(t.db, request)).toBeUndefined();
  });

  it('count toward what a company may store, with credit for those they replace', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    expect(await save('en', 90)).toBe('saved');
    await expect(save('de', 11)).rejects.toMatchObject({ kind: 'storage' });
    expect(await save('en', 100)).toBe('saved');
    await expect(save('en', 101)).rejects.toMatchObject({ kind: 'storage' });
  });

  it('count only once when two courses play the same file', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    expect(await save('en', 90)).toBe('saved');
    await seedCourse(t.db, org, { ...VIDEO_CONTENT, contentUrl: null, videoId });
    expect(await save('de', 10)).toBe('saved');
    await expect(save('de', 11)).rejects.toMatchObject({ kind: 'storage' });
  });

  it('stop at the most a video can have, and need a video that is ready', async () => {
    expect([await save('en', 1), await save('de', 1)]).toEqual(['saved', 'saved']);
    expect([await save('fr', 1), await save('de', 2)]).toEqual(['too_many', 'saved']);
    const open = await seedVideo(t.db, org, null);
    expect(await save('en', 1, open.id)).toBe('not_found');
    expect(await listCaptions(t.db, { organisationId: org, videoId: open.id })).toBeUndefined();
  });

  it('are removed with their video', async () => {
    await save('en', 1);
    await t.db.delete(schema.enrolments).where(eq(schema.enrolments.organisationId, org));
    await t.db.delete(schema.courses).where(eq(schema.courses.organisationId, org));
    await t.db.update(videos).set({ state: 'deleting' }).where(eq(videos.id, videoId));
    await forgetVideos(t.db, [videoId]);
    const left = eq(videoCaptions.videoId, videoId);
    expect(await t.db.select().from(videoCaptions).where(left)).toEqual([]);
  });

  it('move to another LMS with their video, and stay behind with one that does not go', async () => {
    const vtt = await seedCaptions(t.db, org, videoId, 'pt-BR');
    const gone = await seedVideo(t.db, org, null, READY);
    await seedCaptions(t.db, org, gone.id);
    await t.db.update(videos).set({ state: 'deleting' }).where(eq(videos.id, gone.id));
    const { rows } = await readMovedPage(t.db, org, 'video_captions');
    expect(rows).toMatchObject([{ video_id: videoId, language: 'pt-BR', vtt }]);
  });
});

describe('the captions of a deleted course', () => {
  let courseId: string;
  let file: string;
  const remove = () => removeCaptions(t.db, unnamed(org), { videoId: file, language: 'en' });
  const list = () => listCaptions(t.db, { organisationId: org, videoId: file });

  beforeEach(async () => {
    courseId = await seedCourse(t.db, org, { published: false });
    file = (await seedCourseFile(t.db, org, courseId)).id;
    await seedCaptions(t.db, org, file);
    expect(await deleteCourse(t.db, unnamed(org), courseId)).toBe('deleted');
  });

  it('cannot be read or changed, and are there when it comes back', async () => {
    expect(await list()).toBeUndefined();
    expect(await save('de', 10, file)).toBe('not_found');
    expect(await remove()).toBe(false);
    await restoreCourse(t.db, unnamed(org), courseId);
    expect(await list()).toEqual(['en']);
  });

  it('stay as they are for a copy that plays the same file', async () => {
    await seedCourse(t.db, org, { ...VIDEO_CONTENT, contentUrl: null, videoId: file });
    expect(await list()).toEqual(['en']);
    expect(await save('de', 10, file)).toBe('saved');
    expect(await remove()).toBe(true);
  });
});
