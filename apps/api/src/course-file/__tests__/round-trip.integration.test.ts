import { CAPTIONS_MAX_BYTES } from '@open-lms/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { schema } from '@open-lms/db';
import {
  ASSIGNMENT_ITEM,
  COACH_ITEM,
  ROLEPLAY_ITEM,
  seedCourse,
  seedHandIn,
  seedItem,
  seedModule,
} from '@open-lms/db/testing';
import {
  type CourseWorld,
  filesIn,
  jsonIn,
  openCourseWorld,
  VTT,
  WITH_KEY,
} from './course-world.js';

let w: CourseWorld;
let author: Actor;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

describe('a course that is downloaded and brought in again', () => {
  it('is the same course: its own file is the same, byte for byte', async () => {
    const zip = await w.download(author, await w.wholeCourse(author));
    const { course, toolsLeftOut } = await w.bringIn(author, zip);
    expect(toolsLeftOut).toEqual([]);
    expect(course).toMatchObject({
      title: 'Brände löschen',
      published: false,
      moduleCounts: { modules: 3, items: 8 },
    });
    const again = await w.download(author, course.id);
    // Said first, as it names what differs.
    expect(jsonIn(await filesIn(again))).toEqual(jsonIn(await filesIn(zip)));
    expect((await filesIn(again)).get('pages/2.json')?.toString()).toContain('"chapters"');
    expect(again.equals(zip)).toBe(true);
  });

  it('has each file once, with names of their own', async () => {
    const files = await filesIn(await w.download(author, await w.wholeCourse(author)));
    expect([...files.keys()]).toEqual([
      'course.json',
      'pictures/1.png',
      'pictures/2.png',
      'pictures/3.png',
      'pages/1.json',
      'pages/2.json',
      ...['empty.txt', 'imsmanifest.xml', 'index.html', 'js/app.js', 'two.html'].map(
        (name) => `packages/1/${name}`,
      ),
      'packages/1/Übungen/Größe.txt',
      'packages/2/cmi5.xml',
      'packages/2/index.html',
    ]);
  });

  it('keeps an address as its author typed it, with a key in it', async () => {
    const files = await filesIn(await w.download(author, await w.wholeCourse(author)));
    expect(jsonIn(files).modules[0].lessons[0].content.url).toBe(WITH_KEY);
  });

  it.each([COACH_ITEM, ROLEPLAY_ITEM])('can be a $kind as a whole', async (item) => {
    const zip = await w.download(author, await w.launchedCourse(item));
    const { course } = await w.bringIn(author, zip);
    expect(course.content).toMatchObject({ kind: item.kind, targetId: item.launchTargetId });
    expect((await w.download(author, course.id)).equals(zip)).toBe(true);
  });

  it('keeps an assignment, and nothing that was handed in for it', async () => {
    const empty = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
    const id = await seedCourse(w.db, w.org, empty);
    const module = await seedModule(w.db, { organisationId: w.org, courseId: id });
    const itemId = await seedItem(w.db, module, 0, ASSIGNMENT_ITEM);
    await seedItem(w.db, module, 1, {
      ...ASSIGNMENT_ITEM,
      handInWays: 'text,file',
      optional: true,
    });
    const learner = { organisationId: w.org, userId: (await w.actor()).id, courseId: id };
    const [enrolment] = await w.db.insert(schema.enrolments).values(learner).returning();
    await seedHandIn(w.db, { organisationId: w.org, enrolmentId: enrolment.id, itemId });
    const zip = await w.download(author, id);
    const file = jsonIn(await filesIn(zip));
    expect(file.version).toBe(11);
    expect(file.modules[0].lessons[1].optional).toBe(true);
    expect(file.modules[0].lessons[0].content).toEqual({
      kind: 'assignment',
      instructions: ASSIGNMENT_ITEM.instructions,
      accepts: ['text', 'link'],
    });
    expect(file.modules[0].lessons[1].content).toMatchObject({ accepts: ['text'], files: true });
    const { course } = await w.bringIn(author, zip);
    expect((await w.download(author, course.id)).equals(zip)).toBe(true);
    expect(await w.db.$count(schema.handIns)).toBe(1);
    expect(await w.db.$count(schema.handInFiles)).toBe(1);
  });

  it('keeps captions as large as the LMS keeps any', async () => {
    const large = `${VTT.trimEnd()}${'\nHello'.repeat(300_000)}\n`;
    expect(Buffer.byteLength(large)).toBeGreaterThan(CAPTIONS_MAX_BYTES);
    const zip = await w.download(author, await w.videoCourse(undefined, large));
    const { course } = await w.bringIn(author, zip);
    expect((await w.download(author, course.id)).equals(zip)).toBe(true);
  });

  it('keeps an uploaded video and its captions', async () => {
    const zip = await w.download(author, await w.videoCourse());
    expect([...(await filesIn(zip)).keys()]).toEqual([
      'course.json',
      'videos/1.mp4',
      'videos/1.de.vtt',
      'videos/1.en.vtt',
    ]);
    const { course } = await w.bringIn(author, zip);
    expect(course.content).toMatchObject({
      kind: 'video',
      durationSeconds: 60,
      file: { fileName: 'lesson.mp4' },
    });
    expect((await w.download(author, course.id)).equals(zip)).toBe(true);
  });

  it('makes a course of its own each time', async () => {
    const zip = await w.download(author, await w.wholeCourse(author));
    const [one, two] = [await w.bringIn(author, zip), await w.bringIn(author, zip)];
    expect(one.course.id).not.toBe(two.course.id);
    expect((await author.call('delete', `/courses/${one.course.id}`)).status).toBe(200);
    expect((await w.download(author, two.course.id)).equals(zip)).toBe(true);
  });

  it('can be brought in by another company, where it can be published', async () => {
    const zip = await w.download(author, await w.videoCourse());
    const other = await w.actor(['author'], w.otherOrg);
    const { course } = await w.bringIn(other, zip);
    expect((await other.call('post', `/courses/${course.id}/publish`)).status).toBe(200);
    expect((await author.call('get', `/courses/${course.id}`)).status).toBe(404);
    expect((await w.download(other, course.id)).equals(zip)).toBe(true);
  });
});
