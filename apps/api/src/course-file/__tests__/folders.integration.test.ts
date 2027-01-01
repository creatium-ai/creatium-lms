import { CheckedCourseFile } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { FILE_ITEM, seedCourse, seedItem, seedLessonFile, seedModule } from '@open-lms/db/testing';
import { asc, eq } from 'drizzle-orm';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { pdf, PDF_TYPE } from '../../lesson-files/__tests__/file-bytes.js';
import { type CourseWorld, EMPTY, filesIn, jsonIn, openCourseWorld } from './course-world.js';

const { courseItems, lessonFiles } = schema;

let w: CourseWorld;
let author: Actor;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

async function keptFile(fileName: string): Promise<string> {
  const length = pdf().length;
  const id = await seedLessonFile(w.db, w.org, { fileName, byteSize: length });
  const key = `lesson-files/${w.org}/${id}`;
  await w.media.put(key, Readable.from([pdf()]), { length, contentType: PDF_TYPE });
  return id;
}

it('a lesson with several files comes back with all of them, in order', async () => {
  const courseId = await seedCourse(w.db, w.org, { ...EMPTY, title: 'Papers' });
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const [first, second, third] = [
    await keptFile('One.pdf'),
    await keptFile('Two.pdf'),
    await keptFile('Three.pdf'),
  ];
  const several = { fileId: first, moreFileIds: [third, second] };
  await seedItem(w.db, module, 0, { ...FILE_ITEM, ...several, completionRule: 'on_open' });
  const zip = await w.download(author, courseId);
  const json = jsonIn(await filesIn(zip));
  expect(json.version).toBe(9);
  expect(json.modules[0].lessons[0].content).toEqual({
    ...{ kind: 'file', file: 'files/1.pdf', name: 'One.pdf' },
    more: [
      { file: 'files/2.pdf', name: 'Three.pdf' },
      { file: 'files/3.pdf', name: 'Two.pdf' },
    ],
  });

  const checked = await author.upload('/courses/import/check', zip, 'application/zip', 'post');
  const [lesson] = CheckedCourseFile.parse(checked.body).modules?.[0]?.lessons ?? [];
  expect(lesson).toMatchObject({ kind: 'file', fileCount: 3 });

  const { course } = await w.bringIn(author, zip);
  const [item] = await w.db
    .select()
    .from(courseItems)
    .where(eq(courseItems.courseId, course.id))
    .orderBy(asc(courseItems.position));
  expect(item.completionRule).toBe('on_open');
  const nameOf = async (id: string) =>
    (await w.db.select().from(lessonFiles).where(eq(lessonFiles.id, id)))[0].fileName;
  const names = await Promise.all([item.fileId as string, ...item.moreFileIds].map(nameOf));
  expect(names).toEqual(['One.pdf', 'Three.pdf', 'Two.pdf']);
});
