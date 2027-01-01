import { type CourseContents, readCourseContents, schema } from '@open-lms/db';
import { fileItem, READY, seedCourse, seedItem, seedModule, seedVideo } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Actor, openWorld } from '../../__tests__/world.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { videoLimits } from '../../videos/settings.js';
import { Files as FilesOfUpload } from '../files.js';
import { type CourseFile } from '../format.js';
import { headerOf } from '../version.js';
import { checkSize } from '../size.js';
import { type CourseWorld, EMPTY, filesIn, jsonIn, openCourseWorld, VTT } from './course-world.js';

const { courseItems, courses, packageLeftovers, videoCaptions, videos } = schema;
const MiB = 1024 ** 2;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Files = Map<string, Buffer>;

let w: CourseWorld;
let author: Actor;
let courseId: string;
let zip: Buffer;
let files: Files;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
  courseId = await w.filmLessons();
  zip = await w.download(author, courseId);
  files = await filesIn(zip);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => w.close());

const changed = (change: (copy: Files, course: Json) => void): Buffer => {
  const copy = new Map(files);
  const course = jsonIn(files);
  change(copy, course);
  copy.set('course.json', Buffer.from(JSON.stringify(course)));
  return buildZip([...copy].map(([name, data]) => ({ name, data })));
};

describe('lessons that play uploaded videos', () => {
  it('are in the file, with each video once, and its captions', () => {
    expect([...files.keys()]).toEqual([
      ...['course.json', 'videos/1.mp4', 'videos/1.de.vtt', 'videos/2.webm'],
    ]);
    const lessons = jsonIn(files).modules.flatMap((module: Json) => module.lessons);
    const shared = {
      ...{ kind: 'video-file', file: 'videos/1.mp4', name: 'intro.mp4' },
      captions: [{ language: 'de', file: 'videos/1.de.vtt' }],
    };
    expect(lessons.map(({ content }: Json) => content)).toEqual([
      { ...shared, completionPercent: 90 },
      expect.objectContaining({ kind: 'link' }),
      {
        ...{ kind: 'video-file', file: 'videos/2.webm', name: 'tour.webm' },
        ...{ completionPercent: 80, captions: [] },
      },
      { ...shared, completionPercent: 50 },
    ]);
  });

  it('come back the same, and the two that shared a file still do', async () => {
    const { course } = await w.bringIn(author, zip);
    expect((await w.download(author, course.id)).equals(zip)).toBe(true);
    const items = await w.db.select().from(courseItems).where(eq(courseItems.courseId, course.id));
    const played = items.flatMap(({ videoId }) => videoId ?? []);
    expect([played.length, new Set(played).size]).toEqual([3, 2]);
    const rows = await w.db.select().from(videos).where(eq(videos.courseId, course.id));
    expect(rows.map(({ id, state }) => [played.includes(id), state])).toEqual([
      [true, 'ready'],
      [true, 'ready'],
    ]);
    const shown = await author.call('get', `/courses/${course.id}/modules`);
    expect(shown.body.modules[0].items[0].content).toMatchObject({
      ...{ kind: 'video', durationSeconds: 60 },
      file: { fileName: 'intro.mp4' },
    });
    expect((await author.call('post', `/courses/${course.id}/publish`)).status).toBe(200);
  });

  // Those of two hundred videos can take gigabytes.
  it('have their captions read again when they are stored, so none are kept meanwhile', async () => {
    const reads = vi.spyOn(FilesOfUpload.prototype, 'read');
    await w.bringIn(author, zip);
    const names = reads.mock.calls.map(([name]) => name);
    expect(names.filter((name) => name === 'videos/1.de.vtt')).toHaveLength(2);
  });

  it('say version 3, which a course without one does not', async () => {
    expect(jsonIn(files).version).toBe(3);
    for (const id of [await w.wholeCourse(author), await w.videoCourse()]) {
      expect(jsonIn(await filesIn(await w.download(author, id))).version).toBe(1);
    }
  });

  it('say version 3 beside a package inside a written lesson, which alone says 2, 4 beside a file, 5 with an order, 9 with several files in one, 10 with a classroom session, 11 with one in the meeting room, 12 with questions, 13 with a collection, 17 with an assignment and 18 with a poll', () => {
    const lesson = (content: Json) => ({ title: 'One', description: null, content });
    const wrapped = {
      kind: 'scorm',
      package: 'packages/1',
      launch: 'a.html',
      page: 'pages/1.json',
    };
    const film = { kind: 'video-file', file: 'videos/1.mp4', name: 'a.mp4', captions: [] };
    const versionWith = (...contents: Json[]) =>
      headerOf([{ title: 'All', lessons: contents.map(lesson) }] as CourseFile['modules']).version;
    expect(versionWith(wrapped)).toBe(2);
    expect(versionWith(wrapped, film)).toBe(3);
    const file = { kind: 'file', file: 'files/1.pdf', name: 'a.pdf' };
    expect(versionWith(file, film, wrapped)).toBe(4);
    const ordered = { ...wrapped, identifier: 'one', prerequisites: true };
    expect(versionWith(ordered, file, film)).toBe(5);
    const more = [{ file: 'files/2.pdf', name: 'b.pdf' }];
    expect(versionWith({ ...file, more }, ordered)).toBe(9);
    const dated = { ...lesson(wrapped), opens: { at: '2027-03-01T09:00:00.000Z' } };
    const withDate = (...contents: Json[]) =>
      headerOf([{ title: 'All', lessons: [dated, ...contents.map(lesson)] }] as never).version;
    expect([withDate(ordered), withDate({ ...file, more })]).toEqual([8, 9]);
    const { page: _, ...alone } = ordered;
    expect(headerOf(null, alone as CourseFile['content']).version).toBe(5);
    expect(versionWith({ kind: 'session', dates: [] }, ordered)).toBe(10);
    expect(versionWith({ kind: 'session', dates: [{ meetingRoom: true }] })).toBe(11);
    expect(versionWith({ kind: 'questions' }, ordered)).toBe(12);
    expect(versionWith({ kind: 'collection' }, ordered)).toBe(13);
    const task = { kind: 'assignment', instructions: 'Plan a talk.', accepts: ['text'] };
    expect(versionWith(task, ordered)).toBe(17);
    const later = { ...lesson(film), opens: { afterDays: 7 } };
    const both = (content: Json) =>
      headerOf([{ title: 'All', lessons: [later, lesson(content)] }] as CourseFile['modules']);
    expect([both(film).version, both(task).version]).toEqual([8, 17]);
    const poll = { kind: 'poll', question: 'Which?', options: [{ text: 'One' }, { text: 'Two' }] };
    expect(versionWith(poll, task)).toBe(18);
    expect(versionWith({ ...task, files: true }, poll)).toBe(19);
    const questions = [
      { text: 'What is good?', answer: 'words' },
      { text: 'How clear is it?', answer: 'points' },
    ];
    const byPeers = { ...task, peerReview: { reviews: 2, questions } };
    expect(versionWith(byPeers, poll)).toBe(20);
  });

  it('are refused where uploaded videos are not set up', async () => {
    const off = await openWorld();
    const id = await seedCourse(off.db, off.org, EMPTY);
    const module = await seedModule(off.db, { organisationId: off.org, courseId: id });
    const { id: videoId } = await seedVideo(off.db, off.org, id, READY);
    await seedItem(off.db, module, 0, fileItem(videoId));
    const someone = await off.actor(['author']);
    const { status, body } = await someone.call('get', `/courses/${id}/export`);
    expect([status, body.error.code]).toEqual([503, 'content_unavailable']);
    await off.close();
  });
});

describe('the size of a course with uploaded videos in its lessons', () => {
  const contents = async () => {
    const actor = { organisationId: w.org, id: author.id, requestId: null };
    const limits = { take: () => undefined, check: () => undefined };
    return (await readCourseContents(w.db, actor, courseId, limits)) as CourseContents;
  };
  const sized = (whole: CourseContents, change: Partial<CourseContents['videos'][number]>) => ({
    ...whole,
    videos: whole.videos.map((video) => ({ ...video, ...change })),
  });

  it('counts each of them once, and refuses too much before anything is sent', async () => {
    const whole = await contents();
    expect(whole.videos).toHaveLength(2);
    // Three lessons play these, which would be 600 MiB if the shared one counted twice.
    expect(() => checkSize(sized(whole, { byteSize: 200 * MiB }))).not.toThrow();
    expect(() => checkSize(sized(whole, { byteSize: 260 * MiB }))).toThrow(/512 MiB/);
  });

  it('counts their captions', async () => {
    const captions = [{ language: 'en', bytes: 260 * MiB }];
    const whole = await contents();
    expect(() => checkSize(sized(whole, { captions }))).toThrow(/512 MiB/);
  });
});

describe('a file with uploaded videos in its lessons is refused, and nothing of it stays', () => {
  const stored = async () => ({
    rows: await Promise.all(
      [courses, videos, videoCaptions, packageLeftovers].map((table) => w.db.$count(table)),
    ),
    objects: w.media.keys().length,
  });
  const firstLesson = (course: Json) => course.modules[0].lessons[0].content;

  it.each<[string, (copy: Files, course: Json) => void, string]>([
    ['when a video is missing', (copy) => copy.delete('videos/2.webm'), 'videos/2.webm'],
    ['when captions are missing', (copy) => copy.delete('videos/1.de.vtt'), 'videos/1.de.vtt'],
    [
      'when the last video is none, with the first stored already',
      (copy) => copy.set('videos/2.webm', Buffer.from('words')),
      'videos/2.webm',
    ],
    [
      'when nobody plays one',
      (copy) => copy.set('videos/3.mp4', Buffer.from('words')),
      'videos/3.mp4',
    ],
    [
      'when two lessons give one video different names',
      (_copy, course) => (firstLesson(course).name = 'other.mp4'),
      'videos/1.mp4',
    ],
    [
      'when two lessons give one video different captions',
      (_copy, course) => (firstLesson(course).captions = []),
      'videos/1.mp4',
    ],
  ])('%s', async (_what, change, path) => {
    const before = await stored();
    const { status, body } = await w.send(author, changed(change));
    expect([status, body.error.code]).toEqual([422, 'package_refused']);
    expect(body.error.details[0].path).toBe(path);
    expect(await stored()).toEqual(before);
  });

  it('when they are more than the company may store', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const large = changed((copy) => {
      for (const name of ['videos/1.mp4', 'videos/2.webm']) {
        copy.set(name, Buffer.concat([copy.get(name) as Buffer, Buffer.alloc(600 * 1024)]));
      }
    });
    const before = await stored();
    expect((await w.send(author, large)).body.error.code).toBe('company_storage_limit');
    expect(await stored()).toEqual(before);
  });

  it('when one is larger than an upload may be, before anything is stored', async () => {
    const small = await openCourseWorld({ videoLimits: { ...videoLimits(), maxBytes: MiB } });
    const someone = await small.actor(['author']);
    const store = vi.spyOn(small.media, 'put');
    const large = changed((copy) => copy.set('videos/2.webm', Buffer.alloc(2 * MiB, VTT)));
    const { status, body } = await small.send(someone, large);
    expect([status, body.error.details[0].path]).toEqual([422, 'videos/2.webm']);
    expect(store).not.toHaveBeenCalled();
    await small.close();
  });
});
