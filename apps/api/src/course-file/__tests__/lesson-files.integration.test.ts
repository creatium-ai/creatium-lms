import { randomBytes, randomUUID } from 'node:crypto';
import { type CourseContents, readCourseContents, schema } from '@open-lms/db';
import { FILE_ITEM, seedCourse, seedItem, seedLessonFile, seedModule } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Actor, openWorld } from '../../__tests__/world.js';
import {
  docm,
  docx,
  oldOffice,
  pdf,
  PDF_TYPE,
  SLIDES_TYPE,
  WORD_TYPE,
} from '../../lesson-files/__tests__/file-bytes.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { checkSize } from '../size.js';
import { type CourseWorld, EMPTY, filesIn, jsonIn, openCourseWorld } from './course-world.js';

const { auditEvents, courseItems, courses, lessonFiles, packageLeftovers } = schema;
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
  courseId = await w.fileLessons();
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

describe('lessons that are a PDF, Word file or slide deck', () => {
  it('are in the file, with each upload once, by its bytes', () => {
    expect([...files.keys()]).toEqual([
      ...['course.json', 'files/1.pdf', 'files/2.docx', 'files/3.pptx'],
    ]);
    expect(files.get('files/1.pdf')).toEqual(pdf());
    const lessons = jsonIn(files).modules.flatMap((module: Json) => module.lessons);
    expect(lessons.map(({ content }: Json) => content)).toEqual([
      { kind: 'file', file: 'files/1.pdf', name: 'Regeln für Brände.pdf' },
      expect.objectContaining({ kind: 'link' }),
      { kind: 'file', file: 'files/2.docx', name: 'Plan.docx' },
      { kind: 'file', file: 'files/3.pptx', name: 'Talk.pptx' },
      { kind: 'file', file: 'files/1.pdf', name: 'Regeln für Brände.pdf' },
    ]);
    expect(jsonIn(files).version).toBe(2);
  });

  it('come back the same with files of their own, and the two that shared one still do', async () => {
    const { course } = await w.bringIn(author, zip);
    expect((await w.download(author, course.id)).equals(zip)).toBe(true);
    const of = eq(courseItems.courseId, course.id);
    const ids = (await w.db.select().from(courseItems).where(of)).flatMap(
      (one) => one.fileId ?? [],
    );
    expect([ids.length, new Set(ids).size]).toEqual([4, 3]);
    const before = await w.db.select().from(courseItems).where(eq(courseItems.courseId, courseId));
    expect(before.some(({ fileId }) => fileId !== null && ids.includes(fileId))).toBe(false);
    const rows = await w.db.select().from(lessonFiles);
    const added = rows.filter(({ id }) => ids.includes(id));
    expect(added.map(({ contentType }) => contentType).toSorted()).toEqual(
      [PDF_TYPE, SLIDES_TYPE, WORD_TYPE].toSorted(),
    );
    expect(
      added.every(({ state, uploadedBy }) => state === 'ready' && uploadedBy === author.id),
    ).toBe(true);
    expect(await w.db.$count(packageLeftovers)).toBe(0);
  });

  it('can be opened and published in the new course', async () => {
    const { course } = await w.bringIn(author, zip);
    const shown = await author.call('get', `/courses/${course.id}/modules`);
    const { kind, file } = shown.body.modules[0].items[0].content;
    expect([kind, file.fileName]).toEqual(['file', 'Regeln für Brände.pdf']);
    const sent = await author.call('get', `/lesson-files/${file.fileId}/file`);
    expect([sent.status, sent.headers['content-type']]).toEqual([200, PDF_TYPE]);
    expect((await author.call('post', `/courses/${course.id}/publish`)).status).toBe(200);
  });

  it('are what their bytes say, whatever they are called', async () => {
    const { course } = await w.bringIn(
      author,
      changed((copy) => copy.set('files/1.pdf', docx())),
    );
    const shown = await author.call('get', `/courses/${course.id}/modules`);
    expect(shown.body.modules[0].items[0].content.file.contentType).toBe(WORD_TYPE);
  });

  it('are refused where uploads are not set up', async () => {
    const off = await openWorld();
    const id = await seedCourse(off.db, off.org, EMPTY);
    const module = await seedModule(off.db, { organisationId: off.org, courseId: id });
    const fileId = await seedLessonFile(off.db, off.org);
    await seedItem(off.db, module, 0, { ...FILE_ITEM, fileId });
    const someone = await off.actor(['author']);
    const out = await someone.call('get', `/courses/${id}/export`);
    expect([out.status, out.body.error.code]).toEqual([503, 'content_unavailable']);
    const back = await someone.upload('/courses/import', zip, 'application/zip', 'post');
    expect([back.status, back.body.error.code]).toEqual([503, 'content_unavailable']);
    await off.close();
  });
});

describe('the download of a course with lesson files', () => {
  it('is never sent without one of them', async () => {
    const id = await w.fileLessons();
    const [{ fileId }] = await w.db.select().from(courseItems).where(eq(courseItems.courseId, id));
    const mine = eq(lessonFiles.id, fileId as string);
    await w.db.update(lessonFiles).set({ state: 'deleting' }).where(mine);
    const before = await w.db.$count(auditEvents);
    expect((await w.exported(author, id)).status).toBe(500);
    expect(await w.db.$count(auditEvents)).toBe(before);
  });

  it('counts each once, and refuses too much before anything is sent', async () => {
    const actor = { organisationId: w.org, id: author.id, requestId: null };
    const limits = { take: () => undefined, check: () => undefined };
    const whole = (await readCourseContents(w.db, actor, courseId, limits)) as CourseContents;
    const sized = (byteSize: number) => ({
      ...whole,
      lessonFiles: whole.lessonFiles.map((one) => ({ ...one, byteSize })),
    });
    expect(whole.lessonFiles).toHaveLength(3);
    // Four lessons are these, which would be 600 MiB if the shared one counted twice.
    expect(() => checkSize(sized(150 * MiB))).not.toThrow();
    expect(() => checkSize(sized(180 * MiB))).toThrow(/512 MiB/);
  });
});

describe('a file with lesson files is refused, and nothing of it stays', () => {
  const stored = async () => ({
    rows: await Promise.all(
      [courses, lessonFiles, packageLeftovers, auditEvents].map((table) => w.db.$count(table)),
    ),
    objects: w.media.keys().length,
  });
  const html = Buffer.from('<html><script>1</script></html>%PDF-1.7 %%EOF');

  it.each<[string, (copy: Files, course: Json) => void, string]>([
    ['when one is missing', (copy) => copy.delete('files/2.docx'), 'files/2.docx'],
    ['when one is a web page', (copy) => copy.set('files/1.pdf', html), 'files/1.pdf'],
    [
      'when the last is something else, with the others stored already',
      (copy) => copy.set('files/3.pptx', buildZip([{ name: 'a.txt', data: 'a' }])),
      'files/3.pptx',
    ],
    ['when one has macros', (copy) => copy.set('files/2.docx', docm()), 'files/2.docx'],
    ['when one is of an old Word', (copy) => copy.set('files/2.docx', oldOffice()), 'files/2.docx'],
    [
      'when one is cut short',
      (copy) => copy.set('files/1.pdf', pdf().subarray(0, 60)),
      'files/1.pdf',
    ],
    ['when one is empty', (copy) => copy.set('files/1.pdf', Buffer.alloc(0)), 'files/1.pdf'],
    ['when no lesson is one of them', (copy) => copy.set('files/4.pdf', pdf()), 'files/4.pdf'],
    [
      'when two lessons give one of them different names',
      (_copy, course) => (course.modules[0].lessons[0].content.name = 'Other.pdf'),
      'files/1.pdf',
    ],
    [
      'when a lesson names a file somewhere else',
      (_copy, course) => (course.modules[0].lessons[0].content.file = '../1.pdf'),
      'course.json.modules.0.lessons.0.content.file',
    ],
  ])('%s', async (_what, change, path) => {
    const before = await stored();
    const { status, body } = await w.send(author, changed(change));
    expect([status, body.error.code]).toEqual([422, 'package_refused']);
    expect(body.error.details[0].path).toBe(path);
    expect(await stored()).toEqual(before);
  });

  it('when a course without modules is one', async () => {
    const before = await stored();
    const alone = changed((_copy, course) => {
      const [{ lessons }] = course.modules;
      Object.assign(course, { modules: null, content: lessons[0].content });
    });
    expect((await w.send(author, alone)).body.error.code).toBe('package_refused');
    expect(await stored()).toEqual(before);
  });

  it('when they are more than the company may store', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    // The upload itself is small enough: only what is in it does not fit.
    const large = changed((copy) => {
      for (const name of ['files/1.pdf', 'files/2.docx']) {
        copy.set(name, Buffer.concat([copy.get(name) as Buffer, Buffer.alloc(600 * 1024)]));
      }
    });
    const before = await stored();
    expect((await w.send(author, large)).body.error.code).toBe('company_storage_limit');
    expect(await stored()).toEqual(before);
  });

  it('when one is larger than an upload may be, before anything is stored', async () => {
    const small = await openCourseWorld({ lessonFileMaxBytes: MiB });
    // Not to be packed: a file that unpacks to far more than its size is refused first.
    const large = changed((copy) => copy.set('files/1.pdf', randomBytes(2 * MiB)));
    const someone = await small.actor(['author']);
    const put = vi.spyOn(small.media, 'put');
    const { status, body } = await small.send(someone, large);
    expect([status, body.error.details[0]]).toMatchObject([
      422,
      { path: 'files/1.pdf', message: expect.stringContaining('up to 1 MiB') },
    ]);
    expect(put).not.toHaveBeenCalled();
    await small.close();
  });

  it('when storage fails halfway, which can be tried again with the same key', async () => {
    const before = await stored();
    const put = w.media.put.bind(w.media);
    let count = 0;
    vi.spyOn(w.media, 'put').mockImplementation((...args) => {
      count += 1;
      return count === 3 ? Promise.reject(new Error('storage is away')) : put(...args);
    });
    const path = `/courses/import?key=${randomUUID()}`;
    const send = () => author.upload(path, zip, 'application/zip', 'post');
    expect((await send()).status).toBeGreaterThanOrEqual(500);
    expect(await stored()).toEqual(before);
    vi.restoreAllMocks();
    expect((await send()).status).toBe(201);
  });
});
