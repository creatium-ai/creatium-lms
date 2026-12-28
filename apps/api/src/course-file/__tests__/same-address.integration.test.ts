import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { schema, findMyOutline, launchItem } from '@open-lms/db';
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
const packageOf = (manifest: string) =>
  buildZip([{ name: 'imsmanifest.xml', data: manifest }, ...validEntries().slice(1)]);
const PACKAGE = packageOf(manifest12('index.html', EXAM));

let w: CourseWorld;
let author: Actor;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

async function course(zip = PACKAGE): Promise<string> {
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const { id } = await seedModule(w.db, { organisationId: w.org, courseId }, 0, 'Practice');
  const path = `/courses/${courseId}/modules/${id}/scorm-package`;
  expect((await author.upload(path, zip, 'application/zip', 'post')).status).toBe(201);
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

const takeOut = (itemId: string) =>
  w.db
    .update(courseItems)
    .set({ moduleId: null, removedAt: new Date() })
    .where(eq(courseItems.id, itemId));

describe('two lessons of one package with the same address', () => {
  it('restores the rule and its manifest identities after export and import', async () => {
    const rule = '<adlcp:prerequisites type="aicc_script">item1</adlcp:prerequisites>';
    const id = await course(
      packageOf(manifest12('index.html', EXAM.replace('</item>', rule + '</item>'))),
    );
    const admin = await author.call('get', '/courses/' + id + '/modules');
    expect(admin.body.modules[0].items[1].package.prerequisiteNote).toContain('We follow');
    const assistant = await author.call('get', '/courses/' + id + '/content');
    expect(assistant.body.modules[0].lessons[1].prerequisiteNote).toContain('We follow');
    const { course: made } = await w.bringIn(author, await w.download(author, id));
    const rows = await w.db.select().from(scormPackages).where(eq(scormPackages.courseId, made.id));
    expect(
      rows.every((row) => !row.warnings.some((note) => note.startsWith('prerequisite:'))),
    ).toBe(true);
    const request = { organisationId: w.org, userId: author.id, courseId: made.id };
    await w.db
      .update(schema.courses)
      .set({ published: true })
      .where(eq(schema.courses.id, made.id));
    await w.db.insert(schema.enrolments).values(request);
    const outline = await findMyOutline(w.db, request);
    if (outline.status !== 'found') {
      throw Error(outline.status);
    }
    const [first, second] = outline.outline.modules[0].items;
    expect(second.opensAfter?.id).toBe(first.id);
    expect((await launchItem(w.db, { ...request, itemId: second.id })).status).toBe('opens_after');
    expect(rows.map((row) => row.lessonOrder)).toEqual(
      expect.arrayContaining([
        { identifier: 'item1' },
        expect.objectContaining({
          identifier: 'exam',
          rule: { id: 'item1' },
          note: expect.stringContaining('We follow'),
        }),
      ]),
    );
  });
  it('keeps longer identifiers used in a rule', async () => {
    const identifier = 'lesson'.repeat(50);
    const rule = '<adlcp:prerequisites type="aicc_script">item1</adlcp:prerequisites>';
    const manifest = manifest12('index.html', EXAM.replace('</item>', rule + '</item>'));
    const id = await course(packageOf(manifest.replaceAll('item1', identifier)));
    const { course: made } = await w.bringIn(author, await w.download(author, id));
    const rows = await w.db.select().from(scormPackages).where(eq(scormPackages.courseId, made.id));
    expect(rows.map((row) => row.lessonOrder?.rule)).toContainEqual({ id: identifier });
  });
  it('keeps legacy packages unenforced when exporting and importing them', async () => {
    const rule = '<adlcp:prerequisites type="aicc_script">item1</adlcp:prerequisites>';
    const id = await course(
      packageOf(manifest12('index.html', EXAM.replace('</item>', rule + '</item>'))),
    );
    await w.db
      .update(scormPackages)
      .set({ lessonOrder: null, warnings: ['prerequisites-not-enforced'] })
      .where(eq(scormPackages.courseId, id));
    const { course: made } = await w.bringIn(author, await w.download(author, id));
    const rows = await w.db.select().from(scormPackages).where(eq(scormPackages.courseId, made.id));
    expect(rows.map((row) => row.lessonOrder)).toEqual([null, null]);
    expect(rows[0].warnings).toContain('prerequisites-not-enforced');
  });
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
    await takeOut(first.id);
    const { course: made } = await w.bringIn(author, await w.download(author, id));
    expect(await scoresOf(made.id)).toEqual([['The exam', 50]]);
  });

  it('do so too when their titles were stored before a title had a limit', async () => {
    const long = (start: string) => start.padEnd(MAX_TITLE_LENGTH + 50, '.');
    const inFull = [long('Fire safety basics'), long('The exam')];
    const manifest = manifest12('index.html', EXAM)
      .replace('Fire safety basics', inFull[0])
      .replace('The exam', inFull[1]);
    const id = await course(packageOf(manifest));
    const [first, second] = await lessonsOf(id);
    const inPackage = (itemId: string, title: string) =>
      w.db.update(scormPackages).set({ title }).where(eq(scormPackages.itemId, itemId));
    await inPackage(first.id, inFull[0]);
    await inPackage(second.id, inFull[1]);
    await takeOut(first.id);
    const { course: made } = await w.bringIn(author, await w.download(author, id));
    expect(await scoresOf(made.id)).toEqual([[inFull[1].slice(0, MAX_TITLE_LENGTH), 50]]);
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
