import { Course, type UpdateCourseBody } from '@open-lms/contracts';
import { seedCourse, stored } from '@open-lms/db/testing';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { mp4 } from '../../videos/probe/__tests__/media-bytes.js';

// The upload of a video is being completed while somebody else saves its course.

const FILM = mp4();
const LINK = {
  kind: 'link',
  url: 'https://example.test/page',
  completionRule: 'on_confirm',
} as const;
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
  const { url: contentUrl, ...link } = LINK;
  courseId = await seedCourse(w.db, w.org, { ...link, contentUrl, published: false });
});
afterEach(() => void vi.restoreAllMocks());
afterAll(() => w.close());

/** Uploads a file and completes it. The other author saves `changes` once its parts are joined. */
async function completedDuring(changes: UpdateCourseBody) {
  const upload = { fileName: 'a.mp4', byteSize: FILM.length };
  const started = await author.call('post', `/courses/${courseId}/video-uploads`, upload);
  const { uploadId } = started.body as { uploadId: string };
  await author.upload(`/video-uploads/${uploadId}/parts/1`, FILM, 'application/octet-stream');
  const { sizeOf } = store;
  vi.spyOn(store, 'sizeOf').mockImplementationOnce(async (key) => {
    expect((await other.call('patch', `/courses/${courseId}`, changes)).status).toBe(200);
    return sizeOf(key);
  });
  const complete = () => author.call('post', `/video-uploads/${uploadId}/complete`);
  return { uploadId, complete, answer: await complete() };
}

it('keeps the link they saved, and says that the upload was given up', async () => {
  const url = 'https://example.test/new';
  const { answer, complete } = await completedDuring({ content: { ...LINK, url } });
  expect(answer).toMatchObject({
    status: 404,
    body: { error: { code: 'not_found', message: expect.stringMatching(/given up/) } },
  });
  const { body } = await author.call('get', `/courses/${courseId}`);
  expect(Course.parse(body).content).toEqual({ ...LINK, url });
  expect((await complete()).status).toBe(404);
  expect((await author.call('get', `/courses/${courseId}/video-uploads`)).body).toEqual({
    items: [],
  });
});

it('takes the video when they saved another name and the same link', async () => {
  const { answer, uploadId } = await completedDuring({ title: 'New name', content: LINK });
  expect(answer.status).toBe(200);
  expect(await stored.course(w.db, courseId)).toMatchObject({
    title: 'New name',
    videoId: uploadId,
  });
});
