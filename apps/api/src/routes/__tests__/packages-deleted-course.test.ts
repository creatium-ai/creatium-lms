import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { CourseModules, ErrorBody } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { cmi5Zip } from '../../cmi5/__tests__/cmi5-world.js';
import {
  newCourse,
  openPlayerWorld,
  packageZip,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { manifest12, SECOND_SCO } from '../../scorm/package/__tests__/packages.js';
import { type Actor } from '../../__tests__/world.js';

// Someone sends a package, which takes minutes, while somebody else deletes the course.

const PAGE = { title: 'Page', content: { kind: 'link', url: 'https://example.test/page' } };
const LESSONS = () =>
  packageZip([{ name: 'two.html', data: 'Two' }], manifest12('index.html', SECOND_SCO));

let w: PlayerWorld;
let other: Actor;
beforeAll(async () => {
  w = await openPlayerWorld();
  other = await w.actor(['author']);
});
afterEach(() => void vi.restoreAllMocks());
afterAll(() => w.close());

async function divided() {
  const courseId = await newCourse(w);
  const modules = [{ title: 'Practice', items: [PAGE] }];
  const res = await w.author.call('put', `/courses/${courseId}/modules`, { revision: 0, modules });
  const [module] = CourseModules.parse(res.body).modules;
  return { courseId, at: `/courses/${courseId}/modules/${module.id}`, item: module.items[0].id };
}
const whole = async () => {
  const courseId = await newCourse(w);
  return { courseId, at: `/courses/${courseId}` };
};
const lesson = async () => {
  const { courseId, item } = await divided();
  return { courseId, at: `/courses/${courseId}/items/${item}` };
};

const contentOf = async (courseId: string) =>
  (await other.call('get', `/courses/${courseId}/modules`)).body;
const filesOf = (courseId: string) =>
  [...w.store.objects.keys()].filter((key) => key.includes(courseId));

/** Does `work` at the moment the first file of a package is stored. */
function whileStoring(work: () => Promise<unknown>) {
  const { put } = w.store;
  vi.spyOn(w.store, 'put').mockImplementationOnce(async (...file) => {
    await work();
    return put(...file);
  });
}

it.each([
  ['SCORM, for the whole course', 'scorm', 'put', whole, packageZip],
  ['cmi5, for the whole course', 'cmi5', 'put', whole, cmi5Zip],
  ['SCORM, for a module', 'scorm', 'post', divided, packageZip],
  ['cmi5, for a module', 'cmi5', 'post', divided, cmi5Zip],
  ['SCORM with several lessons, for a module', 'scorm', 'post', divided, LESSONS],
  ['SCORM, in place of a lesson', 'scorm', 'put', lesson, packageZip],
  ['cmi5, in place of a lesson', 'cmi5', 'put', lesson, cmi5Zip],
] as const)(
  'leaves a course as it was restored and changed since: %s',
  async (_which, kind, method, make, zip) => {
    const { courseId, at } = await make();
    let now: unknown;
    whileStoring(async () => {
      expect((await other.call('delete', `/courses/${courseId}`)).status).toBe(200);
      const restore = `/deleted-courses/${courseId}/restore`;
      expect((await other.call('post', restore)).status).toBe(200);
      now = await contentOf(courseId);
    });
    const late = await w.author.upload(`${at}/${kind}-package`, zip(), undefined, method);

    expect(late.status).toBe(404);
    expect(ErrorBody.parse(late.body).error.message).toBe('There is no such course');
    expect(await contentOf(courseId)).toEqual(now);
    expect(filesOf(courseId)).toEqual([]);
    const { scormPackages, cmi5Packages } = schema;
    for (const table of [scormPackages, cmi5Packages] as (typeof scormPackages)[]) {
      expect(await w.db.$count(table, eq(table.courseId, courseId))).toBe(0);
    }
  },
);

it('takes one that is sent after the course was restored', async () => {
  const { courseId, at } = await whole();
  await other.call('delete', `/courses/${courseId}`);
  await other.call('post', `/deleted-courses/${courseId}/restore`);
  expect((await w.author.upload(`${at}/scorm-package`, packageZip())).status).toBe(201);
});
