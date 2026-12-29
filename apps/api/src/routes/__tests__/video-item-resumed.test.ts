import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  AttemptProgress,
  CompletedVideoUpload,
  CourseModules,
  ItemLaunchResponse,
  MyOutline,
  VideoUpload,
  VideoUploadList,
} from '@open-lms/contracts';
import { ageAttempt, seedCourse } from '@open-lms/db/testing';
import request from 'supertest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { box, mp4 } from '../../videos/probe/__tests__/media-bytes.js';

const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const LINK = { kind: 'link', url: 'https://example.test/a' } as const;
const PART = 8 * 1024 * 1024;
const FILE = mp4({ media: box('mdat', Buffer.alloc(PART + 1000, 'video-bytes-')) });

let w: World;
let author: Actor;
let learner: Actor;
let courseId: string;

beforeAll(async () => {
  w = await openWorld({ media: memoryMediaStore() });
  author = await w.actor(['author']);
  learner = await w.actor(['learner']);
  courseId = await seedCourse(w.db, w.org, EMPTY);
});
afterAll(() => w.close());

const save = async (revision: number, modules: object[]) => {
  const res = await author.call('put', `/courses/${courseId}/modules`, { revision, modules });
  expect(res.status).toBe(200);
  return CourseModules.parse(res.body);
};
const sendPart = async (uploadId: string, part: number) => {
  const bytes = FILE.subarray((part - 1) * PART, part * PART);
  const path = `/video-uploads/${uploadId}/parts/${part}`;
  expect((await author.upload(path, bytes, 'application/octet-stream')).status).toBe(200);
};
const readItems = (count: number) =>
  Array.from({ length: count }, () => ({ title: 'Read', content: LINK }));

it('an upload that broke off goes on into the module it was for, and is learned there', async () => {
  const { modules } = await save(0, [
    { title: 'One', items: readItems(2) },
    { title: 'Two', items: readItems(1) },
  ]);
  const path = `/courses/${courseId}/modules/${modules[1].id}/video-uploads`;
  const sent = { fileName: 'Long film.mp4', byteSize: FILE.length };
  const started = VideoUpload.parse((await author.call('post', path, sent)).body);
  expect(started.partCount).toBe(2);
  await sendPart(started.uploadId, 2);

  // The page is gone. All that another one knows is the course.
  const list = await author.call('get', `/courses/${courseId}/video-uploads`);
  const [left] = VideoUploadList.parse(list.body).items;
  expect(left).toMatchObject({ moduleId: modules[1].id, receivedParts: [2] });
  await sendPart(left.uploadId, 1);
  const res = await author.call('post', `/video-uploads/${left.uploadId}/complete`);
  const { uploaded } = CompletedVideoUpload.parse(res.body);
  const now = uploaded!.course;
  expect(now.modules.map(({ items }) => items.map(({ title }) => title))).toEqual([
    ['Read', 'Read'],
    ['Read', 'Long film'],
  ]);
  expect(now.modules[1].items[1].id).toBe(uploaded?.itemId);

  const [one, two] = now.modules.map(({ id, title, items }) => ({
    id,
    title: title ?? '',
    items: items.map((item) => ({ id: item.id, title: item.title })),
  }));
  const [first, film] = two.items;
  const half = { ...film, content: { kind: 'video', completionPercent: 50 } };
  await save(now.revision, [one, { ...two, items: [first, half] }]);
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const admin = await w.actor(['admin']);
  await admin.call('put', `/courses/${courseId}/enrolments/${learner.id}`);
  await learnedHalf(film.id);
});

/** Plays the 60 seconds up to half, in two sittings. */
async function learnedHalf(itemId: string): Promise<void> {
  const launch = async () => {
    const res = await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
    return ItemLaunchResponse.parse(res.body);
  };
  const report = async ({ attempt, launchId, playback }: ItemLaunchResponse, at: number) => {
    await ageAttempt(w.db, attempt.attemptId, 60);
    const body = { launchId, positionSeconds: at, watchedSeconds: at, videoId: playback?.videoId };
    const res = await learner.call('post', `/me/attempts/${attempt.attemptId}/progress`, body);
    return AttemptProgress.parse(res.body);
  };
  const first = await launch();
  const played = await request(w.server)
    .get(first.playback?.url ?? 'none')
    .buffer(true);
  expect((played.body as Buffer).equals(FILE)).toBe(true);
  expect(await report(first, 20)).toMatchObject({ completedAt: null });

  const outline = MyOutline.parse(
    (await learner.call('get', `/me/courses/${courseId}/outline`)).body,
  );
  expect(outline.modules[1].items[1]).toMatchObject({ video: { resumeAtSeconds: 20 } });
  const second = await launch();
  expect(second.resumePositionSeconds).toBe(20);
  expect((await report(second, 31)).completedAt).not.toBeNull();
}
