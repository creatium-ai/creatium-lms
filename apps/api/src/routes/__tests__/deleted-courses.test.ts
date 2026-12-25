import { randomUUID } from 'node:crypto';
import { AuditEventsPage, RestorableCourseList, RestoredCourse } from '@open-lms/contracts';
import { seedCourse, seedEnrolment } from '@open-lms/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const DAY_MS = 24 * 60 * 60 * 1000;

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

async function deletedCourse(title: string): Promise<string> {
  const id = await seedCourse(w.db, w.org, { title });
  expect((await author.call('delete', `/courses/${id}`)).status).toBe(200);
  return id;
}
const list = async (query = '') =>
  RestorableCourseList.parse((await author.call('get', `/deleted-courses${query}`)).body);
const linesOf = (courseId: string) =>
  w
    .logLines()
    .filter((line) => line.courseId === courseId)
    .map(({ msg }) => msg);

it('lists what was deleted, with until when it can come back', async () => {
  const id = await deletedCourse('Fire safety');
  const { items } = await list('?search=fire');
  expect(items).toMatchObject([{ id, title: 'Fire safety' }]);
  const { deletedAt, keptUntil } = items[0];
  expect(Date.parse(keptUntil) - Date.parse(deletedAt)).toBe(30 * DAY_MS);
});

it('goes on where a page ended', async () => {
  for (const title of ['Paged one', 'Paged two', 'Paged three']) {
    await deletedCourse(title);
  }
  const first = await list('?search=paged&limit=2');
  const rest = await list(`?search=paged&limit=2&cursor=${first.nextCursor}`);
  expect([...first.items, ...rest.items].map(({ title }) => title)).toEqual([
    'Paged three',
    'Paged two',
    'Paged one',
  ]);
  expect(rest.nextCursor).toBeNull();
});

it('brings one back as a draft, which is a course like any other again', async () => {
  const id = await deletedCourse('Ladders');
  expect((await author.call('get', `/courses/${id}`)).status).toBe(404);
  const answer = await author.call('post', `/deleted-courses/${id}/restore`);
  expect(RestoredCourse.parse(answer.body)).toMatchObject({
    course: { id, title: 'Ladders', published: false },
    lost: { enrolmentRules: 0, learningPaths: 0 },
  });
  expect((await author.call('get', `/courses/${id}`)).body).toMatchObject({ id });
  expect((await list('?search=ladders')).items).toEqual([]);
  expect(linesOf(id)).toContain('deleted course restored');
});

it('deletes one now, and records that apart', async () => {
  const id = await deletedCourse('Forklifts');
  const answer = await author.call('delete', `/deleted-courses/${id}`);
  expect([answer.status, answer.body]).toEqual([200, { id }]);
  expect((await author.call('post', `/deleted-courses/${id}/restore`)).status).toBe(404);
  expect(linesOf(id)).toContain('deleted course removed for good');
  const admin = await w.actor(['admin']);
  const page = await admin.call('get', `/audit-events?subjectType=course&subjectId=${id}`);
  const records = AuditEventsPage.parse(page.body).items;
  expect(records.map(({ action }) => action)).toEqual([
    'course.deleted_for_good',
    'course.deleted',
  ]);
  expect(records[0].subject).toMatchObject({ name: 'Forklifts', status: 'deleted' });
});

it('knows only deleted courses, and only those of the caller', async () => {
  const live = await seedCourse(w.db, w.org);
  const { courseId: enrolled } = await seedEnrolment(w.db, w.org);
  for (const id of [live, enrolled, randomUUID()]) {
    expect((await author.call('delete', `/deleted-courses/${id}`)).status).toBe(404);
    expect((await author.call('post', `/deleted-courses/${id}/restore`)).status).toBe(404);
  }
  expect((await author.call('get', `/courses/${live}`)).status).toBe(200);
});

it('is not for people who cannot manage courses', async () => {
  const id = await deletedCourse('Not yours');
  for (const role of [[], ['manager']] as const) {
    const person = await w.actor([...role]);
    const answers = await Promise.all([
      person.call('get', '/deleted-courses'),
      person.call('post', `/deleted-courses/${id}/restore`),
      person.call('delete', `/deleted-courses/${id}`),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
  }
});
