import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CompletedVideoUpload,
  CourseModules,
  ItemLaunchResponse,
  VideoUpload,
  VideoUploadList,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedModule } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { mp4 } from '../../videos/probe/__tests__/media-bytes.js';

const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const LINK = { kind: 'link', url: 'https://example.test/a' } as const;
const ADDRESS = { kind: 'video', url: 'https://example.test/v.mp4', durationSeconds: 30 } as const;
const FILE = mp4();

const store = memoryMediaStore();
let w: World;
let author: Actor;
let courseId: string;
let modules: CourseModules;

beforeAll(async () => {
  w = await openWorld({ media: store });
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const put = (body: object, revision = modules.revision) =>
  author.call('put', `/courses/${courseId}/modules`, { revision, modules: [body] });
async function saved(body: object): Promise<CourseModules> {
  const res = await put(body);
  expect(res.status).toBe(200);
  modules = CourseModules.parse(res.body);
  return modules;
}

beforeEach(async () => {
  courseId = await seedCourse(w.db, w.org, EMPTY);
  modules = { courseId, revision: 0, modules: [], canChange: true };
  await saved({
    title: 'Basics',
    items: [
      { title: 'Read', content: LINK },
      { title: 'Watch', content: ADDRESS },
    ],
  });
});

const moduleId = () => modules.modules[0].id;
const itemId = (at = 1) => modules.modules[0].items[at].id;
const intoModule = () => `/courses/${courseId}/modules/${moduleId()}/video-uploads`;
const intoItem = (at?: number) => `/courses/${courseId}/items/${itemId(at)}/video-uploads`;
const start = (path: string, by = author) =>
  by.call('post', path, { fileName: 'Lesson 1.mp4', byteSize: FILE.length });
const complete = (uploadId: string) => author.call('post', `/video-uploads/${uploadId}/complete`);
const seen = (res: { status: number; body: unknown }) => [
  res.status,
  (res.body as { error?: { code: string } }).error?.code,
];
const said = (res: { body: unknown }) => (res.body as { error: { message: string } }).error.message;

async function sent(path: string): Promise<string> {
  const res = await start(path);
  expect(res.status).toBe(201);
  const { uploadId } = VideoUpload.parse(res.body);
  const octets = 'application/octet-stream';
  const part = await author.upload(`/video-uploads/${uploadId}/parts/1`, FILE, octets);
  expect(part.status).toBe(200);
  return uploadId;
}
async function finished(uploadId: string) {
  const res = await complete(uploadId);
  expect(res.status).toBe(200);
  const done = CompletedVideoUpload.parse(res.body);
  modules = done.uploaded?.course ?? modules;
  return done;
}

const openUploads = async () => {
  const list = await author.call('get', `/courses/${courseId}/video-uploads`);
  return VideoUploadList.parse(list.body).items.map(({ uploadId }) => uploadId);
};
const stateOf = async (uploadId: string) => {
  const { videos } = schema;
  return (await w.db.select().from(videos).where(eq(videos.id, uploadId)))[0].state;
};

describe('uploading a video for a module', () => {
  it('becomes a new item at its end, and the course is answered with it', async () => {
    const uploadId = await sent(intoModule());
    const list = await author.call('get', `/courses/${courseId}/video-uploads`);
    expect(VideoUploadList.parse(list.body).items).toMatchObject([
      { uploadId, courseId, moduleId: moduleId() },
    ]);
    const done = await finished(uploadId);
    expect(done).toMatchObject({ id: courseId, content: null, moduleCounts: { items: 3 } });
    expect(done.uploaded?.course).toMatchObject({ revision: 2, canChange: true });
    const items = done.uploaded?.course.modules[0].items ?? [];
    expect(items.map(({ title }) => title)).toEqual(['Read', 'Watch', 'Lesson 1']);
    expect(items[2]).toMatchObject({
      id: done.uploaded?.itemId,
      content: {
        kind: 'video',
        url: null,
        durationSeconds: 60,
        completionPercent: 90,
        file: { videoId: uploadId, fileName: 'Lesson 1.mp4' },
      },
    });
    const stored = await author.call('get', `/courses/${courseId}/modules`);
    expect(stored.body).toEqual(done.uploaded?.course);
  });

  it('answers a second complete the same, for a caller who lost the first answer', async () => {
    for (const path of [intoModule(), intoItem()]) {
      const uploadId = await sent(path);
      const first = await complete(uploadId);
      const second = await complete(uploadId);
      expect([second.status, second.body]).toEqual([200, first.body]);
    }
  });

  it('takes ids in capitals', async () => {
    const path = `/courses/${courseId.toUpperCase()}/modules/${moduleId().toUpperCase()}`;
    expect(VideoUpload.parse((await start(`${path}/video-uploads`)).body)).toMatchObject({
      courseId,
      moduleId: moduleId(),
    });
  });

  it('is refused when the module is taken out meanwhile, and lands nowhere else', async () => {
    const uploadId = await sent(intoModule());
    await saved({ title: 'Another', items: [] });
    const res = await complete(uploadId);
    expect(seen(res)).toEqual([404, 'not_found']);
    expect(said(res)).toBe('The module this video was for is no longer in the course');
    const now = await author.call('get', `/courses/${courseId}/modules`);
    expect(now.body).toEqual(modules);
    expect(await openUploads()).toEqual([]);
    expect(seen(await complete(uploadId))).toEqual([404, 'not_found']);
    expect(await stateOf(uploadId)).toBe('deleting');
  });

  it('ends an upload to an item or a course that is gone, too', async () => {
    const toItem = await sent(intoItem());
    await saved({ title: 'Another', items: [] });
    const res = await complete(toItem);
    expect(seen(res)).toEqual([404, 'not_found']);
    expect(said(res)).toBe('The item this video was for is no longer in the course');
    expect(await openUploads()).toEqual([]);

    const orphan = await sent(intoModule());
    expect((await author.call('delete', `/courses/${courseId}`)).status).toBe(200);
    const gone = await complete(orphan);
    expect(seen(gone)).toEqual([404, 'not_found']);
    expect(said(gone)).toBe('The course of this upload is no longer there');
    expect([await stateOf(toItem), await stateOf(orphan)]).toEqual(['deleting', 'deleting']);
  });

  it('keeps the upload while the module is full, for when there is room again', async () => {
    const uploadId = await sent(intoModule());
    const read = { title: 'Read', content: LINK };
    const [module] = modules.modules;
    await saved({ id: module.id, title: 'Full', items: Array.from({ length: 100 }, () => read) });
    expect(seen(await complete(uploadId))).toEqual([409, 'module_full']);
    expect(await openUploads()).toEqual([uploadId]);
    await saved({ id: module.id, title: 'Room', items: [read] });
    expect((await finished(uploadId)).uploaded?.course.modules[0].items).toHaveLength(2);
  });

  it('refuses a course without modules', async () => {
    const whole = await seedCourse(w.db, w.org);
    const res = await start(`/courses/${whole}/modules/${whole}/video-uploads`);
    expect(seen(res)).toEqual([409, 'conflict']);
    expect(said(res)).toBe('Save this course with its modules first');
  });

  it('refuses a full module', async () => {
    const items = Array.from({ length: 100 }, () => ({ title: 'Read', content: LINK }));
    await saved({ title: 'Full', items });
    expect(seen(await start(intoModule()))).toEqual([409, 'module_full']);
  });
});

describe('who may upload to a place in a course', () => {
  it('is no learner and no author of another company, and only a place in it', async () => {
    const learner = await w.actor(['learner']);
    const stranger = await w.actor(['author'], w.otherOrg);
    for (const path of [intoModule(), intoItem()]) {
      expect((await start(path, learner)).status).toBe(403);
      expect((await start(path, stranger)).status).toBe(404);
    }
    const other = await seedCourse(w.db, w.org, EMPTY);
    const module = await seedModule(w.db, { organisationId: w.org, courseId: other });
    const res = await start(`/courses/${courseId}/modules/${module.id}/video-uploads`);
    expect(seen(res)).toEqual([404, 'not_found']);
    expect(seen(await start(`/courses/${other}/items/${itemId()}/video-uploads`))).toEqual([
      404,
      'not_found',
    ]);
  });
});

describe('uploading a video for an item', () => {
  it('takes the place of its address, and the item keeps its title', async () => {
    const id = itemId();
    const done = await finished(await sent(intoItem()));
    expect(done.uploaded).toMatchObject({
      itemId: id,
      course: { modules: [{ items: [{}, { id, title: 'Watch', content: { url: null } }] }] },
    });
  });

  it('is refused once a newer upload took its place, and ends', async () => {
    const older = await sent(intoItem());
    const newer = await sent(intoItem());
    const done = await finished(newer);
    const res = await complete(older);
    expect(seen(res)).toEqual([409, 'item_changed']);
    expect(said(res)).toBe(
      'This item was given other content after the upload began, so nothing was replaced',
    );
    const now = await author.call('get', `/courses/${courseId}/modules`);
    expect(now.body).toEqual(done.uploaded?.course);
    expect(modules.modules[0].items[1].content).toMatchObject({ file: { videoId: newer } });
    // It is not offered to be finished, asking again finds nothing, and its file is swept.
    expect(await openUploads()).toEqual([]);
    expect(seen(await complete(older))).toEqual([404, 'not_found']);
    expect(await stateOf(older)).toBe('deleting');
    // The one that took its place is still answered as done.
    expect((await complete(newer)).status).toBe(200);
  });

  it('saves another share to watch without an address, and refuses that without a file', async () => {
    await finished(await sent(intoItem()));
    const content = { kind: 'video', completionPercent: 40 };
    const kept = { id: itemId(), title: 'Watch', content };
    const after = await saved({ title: 'Basics', items: [kept] });
    expect(after.modules[0].items[0].content).toMatchObject({
      completionPercent: 40,
      durationSeconds: 60,
      url: null,
      file: { fileName: 'Lesson 1.mp4' },
    });

    const back = await saved({
      title: 'Basics',
      items: [{ ...kept, content: ADDRESS }],
    });
    expect(back.modules[0].items[0].content).toMatchObject({ url: ADDRESS.url, file: null });
    const res = await put({ title: 'Basics', items: [kept] });
    expect(seen(res)).toEqual([400, 'validation_failed']);
    expect(JSON.stringify(res.body)).toContain('body.modules.0.items.0.content.url');
  });
});

describe('a learner in a course with an uploaded video in a module', () => {
  async function published() {
    const { uploaded } = await finished(await sent(intoItem()));
    expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
    const admin = await w.actor(['admin']);
    const learner = await w.actor(['learner']);
    await admin.call('put', `/courses/${courseId}/enrolments/${learner.id}`);
    return { learner, path: `/me/courses/${courseId}/items/${uploaded?.itemId}` };
  }

  it('opens it with an address for the file, which plays', async () => {
    const { learner, path } = await published();
    const launch = ItemLaunchResponse.parse((await learner.call('post', `${path}/launch`)).body);
    expect(launch.content).toMatchObject({ kind: 'video', url: null, durationSeconds: 60 });
    const played = await request(w.server)
      .get(launch.playback?.url ?? 'none')
      .buffer(true);
    expect([played.status, (played.body as Buffer).equals(FILE)]).toEqual([200, true]);

    const link = `/me/courses/${courseId}/items/${itemId(0)}/launch`;
    expect((await learner.call('post', link)).body).toMatchObject({ playback: null });
  });

  it('sees a picture of it first; someone without the course gets neither', async () => {
    const { learner, path } = await published();
    expect((await learner.call('get', `${path}/video-preview`)).status).toBe(200);
    const outsider = await w.actor(['learner']);
    expect((await outsider.call('get', `${path}/video-preview`)).status).toBe(404);
    expect((await outsider.call('post', `${path}/launch`)).status).toBe(403);
  });
});
