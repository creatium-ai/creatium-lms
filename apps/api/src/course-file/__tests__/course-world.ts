import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bookDoc, PageDoc, type CourseModules, ImportedCourse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  type COACH_ITEM,
  FILE_ITEM,
  fileItem,
  PAGE_ITEM,
  pageDoc,
  READY,
  type ROLEPLAY_ITEM,
  seedCourse,
  seedCourseFile,
  seedItem,
  seedLessonFile,
  seedModule,
  seedVideo,
  VIDEO_ITEM,
} from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import request from 'supertest';
import { type Actor, openWorld } from '../../__tests__/world.js';
import { type AppOptions } from '../../app.js';
import { cmi5Zip } from '../../cmi5/__tests__/cmi5-world.js';
import {
  docx,
  pdf,
  pptx,
  SLIDES_TYPE,
  WORD_TYPE,
} from '../../lesson-files/__tests__/file-bytes.js';
import { SETTINGS } from '../../scorm/__tests__/player-world.js';
import { manifest12, SECOND_SCO, validEntries } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { listZip } from '../../scorm/package/zip.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { mp4, webm } from '../../videos/probe/__tests__/media-bytes.js';
import { COURSE_FILE_LIMITS } from '../limits.js';

export const EMPTY = {
  ...{ kind: null, contentUrl: null, completionRule: null },
  published: false,
} as const;
/** An address with a key in it, as an author may have pasted it. */
export const WITH_KEY = 'https://learn.example.test/sim?key=a1b2&next=%2Fstart#top';
export const VTT = 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello\n';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const png = (text: string) =>
  ({ contentType: 'image/png', bytes: Buffer.concat([PNG, Buffer.from(text)]) }) as const;

/** Two lessons in one package, and a file whose name is not plain ASCII. */
export const twoLessons = (): Buffer =>
  buildZip([
    { name: 'imsmanifest.xml', data: manifest12('index.html', SECOND_SCO) },
    ...validEntries().slice(1),
    { name: 'two.html', data: '<p>Two</p>' },
    { name: 'Übungen/Größe.txt', data: 'groß' },
    { name: 'empty.txt', data: '' },
  ]);

/** The files of a zip by name, in their order, every one checked against its checksum. */
export async function filesIn(zip: Buffer): Promise<Map<string, Buffer>> {
  const folder = await mkdtemp(join(tmpdir(), 'lms-course-file-'));
  try {
    const path = join(folder, 'course.zip');
    await writeFile(path, zip);
    const listing = await listZip(path, COURSE_FILE_LIMITS);
    const files = new Map<string, Buffer>();
    for (const file of listing.files) {
      files.set(file.name, await buffer(listing.open(file)));
    }
    return files;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export const jsonIn = (files: ReadonlyMap<string, Buffer>, name = 'course.json') =>
  JSON.parse((files.get(name) ?? '').toString());

/** The real app on real tables, with storage in memory, and courses that hold everything. */
export async function openCourseWorld(
  options: Pick<AppOptions, 'videoLimits' | 'lessonFileMaxBytes' | 'lti' | 'libraryPackages'> = {},
  playsH5p = false,
) {
  const media = memoryMediaStore();
  const scorm = { store: media, settings: SETTINGS, playsH5p };
  const w = await openWorld({ ...options, media, scorm });

  const exported = ({ token }: Actor, courseId: string) =>
    request(w.server)
      .get(`/courses/${courseId}/export`)
      .set('authorization', `Bearer ${token}`)
      .responseType('blob');
  /** The file of a course. */
  async function download(actor: Actor, courseId: string): Promise<Buffer> {
    const res = await exported(actor, courseId);
    if (res.status !== 200) {
      throw new Error(`not exported: ${res.status} ${String(res.body)}`);
    }
    return res.body as Buffer;
  }
  const send = (actor: Actor, zip: Buffer) =>
    actor.upload('/courses/import', zip, 'application/zip', 'post');
  /** A new course from a file. */
  async function bringIn(actor: Actor, zip: Buffer): Promise<ImportedCourse> {
    const res = await send(actor, zip);
    if (res.status !== 201) {
      throw new Error(`not imported: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return ImportedCourse.parse(res.body);
  }

  async function picture(name: string): Promise<string> {
    const values = { id: randomUUID(), organisationId: w.org, ...png(name) };
    await w.db.insert(schema.lessonPictures).values(values);
    return values.id;
  }
  async function page(text: string, pictureIds: string[], asBook = false): Promise<string> {
    const [row] = await w.db
      .insert(schema.lessonPages)
      .values({
        organisationId: w.org,
        doc: asBook
          ? bookDoc([
              {
                id: 'start',
                title: 'Start',
                level: 1,
                content: [],
                choices: [{ label: 'Read on', to: 'details' }],
              },
              {
                id: 'details',
                title: 'Details',
                level: 2,
                content: PageDoc.parse(pageDoc(text, pictureIds)).content,
              },
            ])
          : pageDoc(text, pictureIds),
        pictureIds,
      })
      .returning();
    return row.id;
  }
  async function upload(
    author: Actor,
    courseId: string,
    moduleId: string,
    kind: string,
    zip: Buffer,
  ) {
    const path = `/courses/${courseId}/modules/${moduleId}/${kind}-package`;
    const res = await author.upload(path, zip, 'application/zip', 'post');
    if (res.status !== 201) {
      throw new Error(`the package was refused: ${JSON.stringify(res.body)}`);
    }
    return res.body.course as CourseModules;
  }
  const module = (courseId: string, position: number, title: string) =>
    seedModule(w.db, { organisationId: w.org, courseId }, position, title);

  /** Every kind of lesson, a picture that two pages show, and a module with nothing in it. */
  async function wholeCourse(author: Actor): Promise<string> {
    const courseId = await seedCourse(w.db, w.org, {
      ...{ ...EMPTY, title: 'Brände löschen', description: 'Every May', inOrder: true },
      ...{ objectives: ['Find the exits', 'Use an extinguisher'], category: 'Safety' },
    });
    const first = await module(courseId, 0, 'First steps');
    const second = await module(courseId, 1, 'Practice');
    await module(courseId, 2, 'Nothing yet');
    const [shared, own] = [await picture('shared'), await picture('own')];
    await seedItem(w.db, first, 0, {
      ...{ title: 'The simulation', description: 'Try it', contentUrl: WITH_KEY },
      ...{ activity: 'simulation', openIn: 'frame', mayRecord: true },
    });
    await seedItem(w.db, first, 1, { title: 'A site', completionRule: 'on_open' });
    const pages = [await page('One', [shared, own, shared]), await page('Two', [shared], true)];
    await seedItem(w.db, first, 2, { ...PAGE_ITEM, pageId: pages[0] });
    await seedItem(w.db, first, 3, { ...PAGE_ITEM, pageId: pages[1] });
    await seedItem(w.db, first, 4, { ...VIDEO_ITEM, completionPercent: 75 });
    await upload(author, courseId, second.id, 'scorm', twoLessons());
    await upload(author, courseId, second.id, 'cmi5', cmi5Zip());
    const cover = { contentType: 'image/png', data: png('cover').bytes.toString('base64') };
    const saved = await author.call('put', `/courses/${courseId}/picture`, cover);
    if (saved.status !== 200) {
      throw new Error(`the picture was refused: ${JSON.stringify(saved.body)}`);
    }
    return courseId;
  }

  /** A course that is a coach or a roleplay: they only open as a whole course. */
  const launchedCourse = (item: typeof COACH_ITEM | typeof ROLEPLAY_ITEM) => {
    const { title, kind, contentUrl, completionRule, launchTargetId } = item;
    // Written as an address is kept: with the slash after the server.
    const values = { title, kind, contentUrl: `${contentUrl}/`, completionRule, launchTargetId };
    return seedCourse(w.db, w.org, values);
  };

  /** A course that plays an uploaded video, with captions in two languages. */
  async function videoCourse(bytes = mp4(), vtt = VTT): Promise<string> {
    const courseId = await seedCourse(w.db, w.org, { title: 'The talk' });
    const { id: videoId, storageKey } = await seedCourseFile(w.db, w.org, courseId);
    const { videos } = schema;
    const about = { byteSize: bytes.length, durationSeconds: 60 };
    await w.db.update(videos).set(about).where(eq(videos.id, videoId));
    await w.db
      .update(schema.courses)
      .set({ durationSeconds: 60 })
      .where(eq(schema.courses.id, courseId));
    const options = { length: bytes.length, contentType: 'video/mp4' };
    await media.put(storageKey, Readable.from([bytes]), options);
    const captions = ['de', 'en'].map((language) => ({ language, vtt }));
    await w.db
      .insert(schema.videoCaptions)
      .values(captions.map((one) => ({ ...one, videoId, organisationId: w.org })));
    return courseId;
  }

  /** An uploaded video that a lesson can play. */
  async function film(courseId: string, fileName: string, bytes: Buffer, contentType: string) {
    const about = { ...READY, fileName, byteSize: bytes.length, durationSeconds: 60 };
    const values = { ...about, contentType: contentType as 'video/mp4' };
    const { id, storageKey } = await seedVideo(w.db, w.org, courseId, values);
    await media.put(storageKey, Readable.from([bytes]), { length: bytes.length, contentType });
    return id;
  }

  /** A course whose lessons play uploaded videos: two of them the same one, with captions. */
  async function filmLessons(): Promise<string> {
    const courseId = await seedCourse(w.db, w.org, { ...EMPTY, title: 'Films' });
    const [first, second] = [
      await module(courseId, 0, 'Watch'),
      await module(courseId, 1, 'Again'),
    ];
    const shared = await film(courseId, 'intro.mp4', mp4(), 'video/mp4');
    const other = await film(courseId, 'tour.webm', webm(), 'video/webm');
    const captions = { videoId: shared, organisationId: w.org, language: 'de', vtt: VTT };
    await w.db.insert(schema.videoCaptions).values(captions);
    const plays = (videoId: string, completionPercent: number) => ({
      ...fileItem(videoId),
      ...{ durationSeconds: 60, completionPercent },
    });
    await seedItem(w.db, first, 0, plays(shared, 90));
    await seedItem(w.db, first, 1, { title: 'A site' });
    await seedItem(w.db, first, 2, plays(other, 80));
    await seedItem(w.db, second, 0, plays(shared, 50));
    return courseId;
  }

  /** An uploaded PDF, Word file or slide deck that a lesson can be. */
  async function uploadedFile(fileName: string, bytes: Buffer, contentType?: string) {
    const about = { fileName, byteSize: bytes.length, ...(contentType && { contentType }) };
    const id = await seedLessonFile(w.db, w.org, about as { fileName: string });
    const options = { length: bytes.length, contentType: 'application/octet-stream' };
    await media.put(`lesson-files/${w.org}/${id}`, Readable.from([bytes]), options);
    return { ...FILE_ITEM, fileId: id };
  }

  /** A course with a lesson of each type of file, and one more that shares the first. */
  async function fileLessons(): Promise<string> {
    const courseId = await seedCourse(w.db, w.org, { ...EMPTY, title: 'Papers' });
    const [first, second] = [await module(courseId, 0, 'Read'), await module(courseId, 1, 'Again')];
    const shared = await uploadedFile('Regeln für Brände.pdf', pdf());
    await seedItem(w.db, first, 0, shared);
    await seedItem(w.db, first, 1, { title: 'A site' });
    await seedItem(w.db, first, 2, await uploadedFile('Plan.docx', docx(), WORD_TYPE));
    await seedItem(w.db, first, 3, await uploadedFile('Talk.pptx', pptx(), SLIDES_TYPE));
    await seedItem(w.db, second, 0, shared);
    return courseId;
  }

  return {
    ...w,
    media,
    exported,
    download,
    send,
    bringIn,
    wholeCourse,
    launchedCourse,
    videoCourse,
    filmLessons,
    fileLessons,
  };
}
export type CourseWorld = Awaited<ReturnType<typeof openCourseWorld>>;
