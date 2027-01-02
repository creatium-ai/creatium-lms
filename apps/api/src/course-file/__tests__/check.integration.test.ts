import { randomUUID } from 'node:crypto';
import { CheckedCourseFile } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedItem, seedLtiTool, seedModule, toolItem } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { type CourseWorld, EMPTY, filesIn, jsonIn, openCourseWorld } from './course-world.js';

const { auditEvents, courses, packageLeftovers, scormPackages } = schema;

let w: CourseWorld;
let author: Actor;
beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => w.close());

const check = (zip: Buffer) =>
  author.upload('/courses/import/check', zip, 'application/zip', 'post');
/** As this LMS packs it: nothing is compressed. */
const plain = (files: ReadonlyMap<string, Buffer>) =>
  buildZip([...files].map(([name, data]) => ({ name, data, method: 0 })));
const kept = async () => ({
  rows: await Promise.all([auditEvents, courses, packageLeftovers].map((of) => w.db.$count(of))),
  objects: w.media.keys().length,
});

it('says what an import then makes, and makes nothing itself', async () => {
  const zip = await w.download(author, await w.wholeCourse(author));
  const before = await kept();
  const res = await check(zip);
  expect(res.status).toBe(200);
  expect(await kept()).toEqual(before);
  const checked = CheckedCourseFile.parse(res.body);
  expect(checked).toMatchObject({ title: 'Brände löschen', kind: null, toolsLeftOut: [] });
  expect(checked.modules?.map(({ title }) => title)).toEqual([
    'First steps',
    'Practice',
    'Nothing yet',
  ]);
  const lessons = checked.modules?.flatMap((module) => module.lessons) ?? [];
  expect(new Set(lessons.map(({ kind }) => kind))).toEqual(
    new Set(['link', 'page', 'video', 'scorm', 'cmi5']),
  );
  const { course } = await w.bringIn(author, zip);
  expect(course.moduleCounts).toEqual({ modules: 3, items: lessons.length });
});

it('names an uploaded video as a video, and a course that is one thing by its type', async () => {
  const films = CheckedCourseFile.parse(
    (await check(await w.download(author, await w.filmLessons()))).body,
  );
  expect(films.modules?.[0].lessons.map(({ kind }) => kind)).toEqual(['video', 'link', 'video']);
  const talk = CheckedCourseFile.parse(
    (await check(await w.download(author, await w.videoCourse()))).body,
  );
  expect(talk).toMatchObject({ kind: 'video', modules: null });
});

it('takes the lessons of an outside tool out of the modules, and names them', async () => {
  const { id: toolId } = await seedLtiTool(w.db, w.org);
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const at = await seedModule(w.db, { organisationId: w.org, courseId }, 0, 'Practice');
  await seedItem(w.db, at, 0, toolItem(toolId));
  await seedItem(w.db, at, 1, { title: 'A site', optional: true });
  const { body } = await check(await w.download(author, courseId));
  expect(body).toEqual({
    title: expect.any(String),
    kind: null,
    modules: [{ title: 'Practice', lessons: [{ title: 'A site', kind: 'link', optional: true }] }],
    toolsLeftOut: [{ module: 'Practice', title: 'Practice in the tool' }],
  });
});

it('refuses a damaged file as an import does, and says where', async () => {
  const files = await filesIn(await w.download(author, await w.wholeCourse(author)));
  const pack = () => buildZip([...files].map(([name, data]) => ({ name, data })));
  files.set('pages/1.json', Buffer.from('{"type":"doc"'));
  const before = await kept();
  const [checked, made] = [await check(pack()), await w.send(author, pack())];
  expect(checked.status).toBe(422);
  expect(checked.body.error.details).toEqual(made.body.error.details);
  expect(checked.body.error.details[0].path).toContain('pages/1.json');
  expect(await kept()).toEqual(before);
});

it.each([
  ['a document', 'files/1.pdf', () => w.fileLessons()],
  ['a video', 'videos/1.mp4', () => w.filmLessons()],
])('looks into %s, and refuses one that is none as an import does', async (_what, name, course) => {
  const files = await filesIn(await w.download(author, await course()));
  expect((await check(plain(files))).status).toBe(200);
  expect(files.has(name)).toBe(true);
  files.set(name, Buffer.from('<p>Only text</p>'.repeat(9)));
  const before = await kept();
  const checked = await check(plain(files));
  expect(checked.status).toBe(422);
  expect(checked.body.error.details[0].path).toBe(name);
  expect(await kept()).toEqual(before);
  const made = await w.send(author, plain(files));
  expect(checked.body.error.details).toEqual(made.body.error.details);
});

it('says that it could not look into documents that were packed again', async () => {
  const files = await filesIn(await w.download(author, await w.fileLessons()));
  const packed = buildZip([...files].map(([name, data]) => ({ name, data })));
  expect((await check(packed)).body).toMatchObject({ uploadsLater: true });
  expect((await check(plain(files))).body).not.toHaveProperty('uploadsLater');
});

it('says when a module and a lesson open', async () => {
  const created = await author.call('post', '/courses', { title: 'Safety' });
  const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };
  const at = '2031-01-05T09:00:00.000Z';
  const items = [{ title: 'Guide', content, opens: { afterDays: 3 } }];
  const modules = [{ title: 'Steps', opens: { at }, items }];
  const path = `/courses/${created.body.id}/modules`;
  expect((await author.call('put', path, { revision: 0, modules })).status).toBe(200);
  const { body } = await check(await w.download(author, created.body.id));
  expect(CheckedCourseFile.parse(body).modules).toMatchObject([
    { title: 'Steps', opens: { at }, lessons: [{ title: 'Guide', opens: { afterDays: 3 } }] },
  ]);
});

it('says what a lesson and a module wait for, by ids of the answer itself', async () => {
  const created = await author.call('post', '/courses', { title: 'Safety' });
  const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };
  const path = `/courses/${created.body.id}/modules`;
  const send = (revision: number, modules: unknown) =>
    author.call('put', path, { revision, modules });
  const { body: saved } = await send(0, [
    { title: 'Steps', items: [{ title: 'Guide', content }] },
    { title: 'After', items: [{ title: 'Next', content }] },
  ]);
  const [first, second] = saved.modules;
  const waits = { when: { match: 'all', conditions: [{ lesson: first.items[0].id }] } };
  const later = { when: { match: 'all', conditions: [{ module: first.id }] } };
  const items = [{ id: second.items[0].id, title: 'Next', opens: waits }];
  const changed = await send(1, [
    { id: first.id, title: 'Steps', items: [{ id: first.items[0].id, title: 'Guide' }] },
    { id: second.id, title: 'After', opens: later, items },
  ]);
  expect(changed.status).toBe(200);
  const { body } = await check(await w.download(author, created.body.id));
  const [steps, after] = CheckedCourseFile.parse(body).modules ?? [];
  expect(after.opens?.when?.conditions).toEqual([{ module: steps.id }]);
  expect(after.lessons[0].opens?.when?.conditions).toEqual([{ lesson: steps.lessons[0].id }]);
  expect([first.id, first.items[0].id]).not.toContain(steps.id);
});

it('asks for no room when the course of the key is there already', async () => {
  const zip = await w.download(author, await w.wholeCourse(author));
  const key = randomUUID();
  const ask = (path: string) => author.upload(`${path}?key=${key}`, zip, 'application/zip', 'post');
  const made = await ask('/courses/import');
  const full = { totalBytes: 2 * 1024 ** 2 };
  await w.db.update(scormPackages).set(full).where(eq(scormPackages.courseId, made.body.course.id));
  vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
  expect((await check(zip)).body.error.code).toBe('company_storage_limit');
  expect((await ask('/courses/import/check')).status).toBe(200);
});

it('refuses what an import would: no required lesson, and a file that is no course', async () => {
  const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };
  const created = await author.call('post', '/courses', { title: 'Safety' });
  const path = `/courses/${created.body.id}/modules`;
  const items = [{ title: 'Guide', content }];
  await author.call('put', path, { revision: 0, modules: [{ title: 'Steps', items }] });
  const file = jsonIn(await filesIn(await w.download(author, created.body.id)));
  file.version = 6;
  file.modules[0].lessons[0].optional = true;
  const zip = buildZip([{ name: 'course.json', data: JSON.stringify(file) }]);
  expect((await check(zip)).status).toBe(422);
  expect((await check(buildZip([{ name: 'readme.txt', data: 'Hello' }]))).status).toBe(422);
});

it('is for whoever manages courses', async () => {
  const learner = await w.actor([]);
  const zip = buildZip([{ name: 'course.json', data: '{}' }]);
  const res = await learner.upload('/courses/import/check', zip, 'application/zip', 'post');
  expect(res.status).toBe(403);
});
