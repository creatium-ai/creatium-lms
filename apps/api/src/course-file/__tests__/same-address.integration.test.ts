import { schema } from '@open-lms/db';
import { seedCourse, seedModule } from '@open-lms/db/testing';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { manifest12, validEntries } from '../../scorm/package/__tests__/packages.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { type CourseWorld, EMPTY, filesIn, jsonIn, openCourseWorld } from './course-world.js';

const { courseItems, scormPackages } = schema;
const EXAM = `<item identifier="exam" identifierref="res1"><title>The exam</title>
  <adlcp:masteryscore>50</adlcp:masteryscore></item>`;
/** Two lessons that open the same file. Only their settings differ. */
const PACKAGE = buildZip([
  { name: 'imsmanifest.xml', data: manifest12('index.html', EXAM) },
  ...validEntries().slice(1),
]);

let w: CourseWorld;
let author: Actor;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

async function course(): Promise<string> {
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const { id } = await seedModule(w.db, { organisationId: w.org, courseId }, 0, 'Practice');
  const path = `/courses/${courseId}/modules/${id}/scorm-package`;
  expect((await author.upload(path, PACKAGE, 'application/zip', 'post')).status).toBe(201);
  return courseId;
}

const lessonsOf = async (courseId: string) =>
  w.db
    .select({ id: courseItems.id, title: scormPackages.title, settings: scormPackages.settings })
    .from(courseItems)
    .innerJoin(scormPackages, eq(scormPackages.itemId, courseItems.id))
    .where(and(eq(courseItems.courseId, courseId), isNull(courseItems.removedAt)))
    .orderBy(asc(courseItems.position));
const scoresOf = async (courseId: string) =>
  (await lessonsOf(courseId)).map(({ title, settings }) => [title, settings.masteryScore]);

describe('two lessons of one package with the same address', () => {
  it('keep their own settings when they changed places', async () => {
    const id = await course();
    const [first, second] = await lessonsOf(id);
    const place = (itemId: string, position: number) =>
      w.db.update(courseItems).set({ position }).where(eq(courseItems.id, itemId));
    await place(first.id, 5);
    await place(second.id, 0);
    const { course: made } = await w.bringIn(author, await w.download(author, id));
    expect(await scoresOf(made.id)).toEqual([
      ['The exam', 50],
      ['Fire safety basics', 80],
    ]);
  });

  it('do so too when the first was taken out', async () => {
    const id = await course();
    const [first] = await lessonsOf(id);
    const removed = { moduleId: null, removedAt: new Date() };
    await w.db.update(courseItems).set(removed).where(eq(courseItems.id, first.id));
    const { course: made } = await w.bringIn(author, await w.download(author, id));
    expect(await scoresOf(made.id)).toEqual([['The exam', 50]]);
  });

  it('are taken in the order of the package when the file does not say which is which', async () => {
    const files = await filesIn(await w.download(author, await course()));
    const said = jsonIn(files);
    for (const { content } of said.modules[0].lessons) {
      expect(content).toHaveProperty('identifier');
      delete content.identifier;
    }
    files.set('course.json', Buffer.from(JSON.stringify(said)));
    const zip = buildZip([...files].map(([name, data]) => ({ name, data })));
    const { course: made } = await w.bringIn(author, zip);
    expect(await scoresOf(made.id)).toEqual([
      ['Fire safety basics', 80],
      ['The exam', 50],
    ]);
  });
});
