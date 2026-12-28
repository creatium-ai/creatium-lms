import { randomUUID } from 'node:crypto';
import {
  AuditEventsPage,
  ErrorBody,
  RestorableCourseList,
  RestoredCourse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedEnrolment, seedLtiTool, seedUnit } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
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

async function authorOverOneUnit(): Promise<Actor> {
  const person = await w.actor(['author']);
  const orgUnitId = await seedUnit(w.db, w.org);
  const role = { organisationId: w.org, userId: person.id, role: 'manager', orgUnitId } as const;
  await w.db.insert(schema.roleAssignments).values(role);
  return person;
}

async function deletedCourse(title: string): Promise<string> {
  const id = await seedCourse(w.db, w.org, { title });
  expect((await author.call('delete', `/courses/${id}`)).status).toBe(200);
  return id;
}
const list = async (query = '') =>
  RestorableCourseList.parse((await author.call('get', `/deleted-courses${query}`)).body);
/** The way to it for someone who sees the deletion of the list. */
const seenIn = ({ items: [{ id, deletion }] }: RestorableCourseList) =>
  `/deleted-courses/${id}?deletion=${deletion}`;
/** One that the list never gave. */
const A_DELETION = '2026-03-01T10:00:00.123456Z';
const actionsOf = async (courseId: string) => {
  const admin = await w.actor(['admin']);
  const page = await admin.call('get', `/audit-events?subjectType=course&subjectId=${courseId}`);
  return AuditEventsPage.parse(page.body).items;
};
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

it('names who deleted a course by the address only to those who may see people', async () => {
  const nameless = await w.actor(['author']);
  const [{ email }] = await w.db
    .update(schema.users)
    .set({ displayName: null })
    .where(eq(schema.users.id, nameless.id))
    .returning();
  const id = await seedCourse(w.db, w.org, { title: 'Ladders' });
  expect((await nameless.call('delete', `/courses/${id}`)).status).toBe(200);

  const readers = {
    author: [author, null],
    'author who manages one team': [await authorOverOneUnit(), null],
    'author who is a manager': [await w.actor(['author', 'manager']), email],
    admin: [await w.actor(['admin']), email],
  } as const;
  for (const [who, [reader, deletedBy]] of Object.entries(readers)) {
    const { status, body } = await reader.call('get', '/deleted-courses?search=ladders');
    expect([who, status, body.items]).toMatchObject([who, 200, [{ id, deletedBy }]]);
    expect(JSON.stringify(body).includes(email)).toBe(deletedBy === email);
  }
  const answers = [
    await author.call('post', `/deleted-courses/${id}/restore`),
    await author.call('delete', `/courses/${id}`),
    await author.call('delete', seenIn(await list('?search=ladders'))),
  ];
  expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
  expect(JSON.stringify(answers.map(({ body }) => body))).not.toContain('@');
  expect((await author.call('get', '/audit-events')).status).toBe(403);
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
    toolRemoved: false,
  });
  expect((await author.call('get', `/courses/${id}`)).body).toMatchObject({ id });
  expect((await list('?search=ladders')).items).toEqual([]);
  expect(linesOf(id)).toContain('deleted course restored');
});

it('says that a course is empty because its tool was removed meanwhile', async () => {
  const { id: ltiToolId } = await seedLtiTool(w.db, w.org);
  const tool = { kind: 'lti', completionRule: 'tool_reports', ltiToolId } as const;
  const id = await seedCourse(w.db, w.org, { title: 'Outside', ...tool });
  await author.call('delete', `/courses/${id}`);
  await w.db.update(schema.ltiTools).set({ removedAt: new Date() });
  const answer = await author.call('post', `/deleted-courses/${id}/restore`);
  expect(RestoredCourse.parse(answer.body)).toMatchObject({
    course: { id, content: null },
    toolRemoved: true,
  });
});

it('deletes one now, and records that apart', async () => {
  const id = await deletedCourse('Forklifts');
  const answer = await author.call('delete', seenIn(await list('?search=forklifts')));
  expect([answer.status, answer.body]).toEqual([200, { id }]);
  expect((await author.call('post', `/deleted-courses/${id}/restore`)).status).toBe(404);
  expect(linesOf(id)).toContain('deleted course removed for good');
  const records = await actionsOf(id);
  expect(records.map(({ action }) => action)).toEqual([
    'course.deleted_for_good',
    'course.deleted',
  ]);
  expect(records[0].subject).toMatchObject({ name: 'Forklifts', status: 'deleted' });
});

it('keeps a course that was restored, changed and deleted again since the list was read', async () => {
  const id = await deletedCourse('Scaffolds');
  const old = seenIn(await list('?search=scaffolds'));
  await author.call('post', `/deleted-courses/${id}/restore`);
  await author.call('patch', `/courses/${id}`, { title: 'Scaffolds, edited' });
  await author.call('delete', `/courses/${id}`);

  const refused = await author.call('delete', old);
  expect(refused.status).toBe(409);
  expect(ErrorBody.parse(refused.body).error).toMatchObject({
    code: 'conflict',
    message: expect.stringContaining('deleted again') as string,
    details: [{ path: 'query.deletion' }],
  });
  const now = await list('?search=scaffolds');
  expect(now.items).toMatchObject([{ id, title: 'Scaffolds, edited' }]);
  const forGood = async () =>
    (await actionsOf(id)).filter(({ action }) => action === 'course.deleted_for_good').length;
  expect(await forGood()).toBe(0);

  expect((await author.call('delete', seenIn(now))).status).toBe(200);
  // As after an answer that got lost.
  for (const way of [seenIn(now), old]) {
    expect((await author.call('delete', way)).status).toBe(404);
  }
  expect(await forGood()).toBe(1);
});

it('deletes for good only with the deletion that was seen', async () => {
  const id = await deletedCourse('Hoists');
  for (const query of ['', '?deletion=', '?deletion=2026-03-01T10:00:00Z', '?deletion=now']) {
    expect((await author.call('delete', `/deleted-courses/${id}${query}`)).status).toBe(400);
  }
  expect((await list('?search=hoists')).items).toHaveLength(1);
});

it('does not bring back a course that was deleted again since the list was read', async () => {
  const id = await deletedCourse('Pulleys');
  const way = ({ items: [{ deletion }] }: RestorableCourseList) =>
    `/deleted-courses/${id}/restore?deletion=${deletion}`;
  const old = way(await list('?search=pulleys'));
  expect((await author.call('post', old)).status).toBe(200);
  await author.call('patch', `/courses/${id}`, { title: 'Pulleys, edited' });
  await author.call('delete', `/courses/${id}`);

  const refused = await author.call('post', old);
  expect(refused.status).toBe(409);
  expect(ErrorBody.parse(refused.body).error).toMatchObject({
    code: 'conflict',
    message: expect.stringContaining('deleted again') as string,
    details: [{ path: 'query.deletion' }],
  });
  const now = await list('?search=pulleys');
  expect(now.items).toMatchObject([{ id, title: 'Pulleys, edited' }]);
  expect((await author.call('post', way(now))).status).toBe(200);
  expect((await author.call('post', way(now))).status).toBe(404);
});

it('brings back a course as it was deleted last for a request that does not say which', async () => {
  const id = await deletedCourse('Winches');
  await author.call('post', `/deleted-courses/${id}/restore`);
  await author.call('patch', `/courses/${id}`, { title: 'Winches, edited' });
  await author.call('delete', `/courses/${id}`);
  const answer = await author.call('post', `/deleted-courses/${id}/restore`);
  expect(RestoredCourse.parse(answer.body).course.title).toBe('Winches, edited');
});

it('knows only deleted courses, and only those of the caller', async () => {
  const live = await seedCourse(w.db, w.org);
  const { courseId: enrolled } = await seedEnrolment(w.db, w.org);
  for (const id of [live, enrolled, randomUUID()]) {
    const way = `/deleted-courses/${id}?deletion=${A_DELETION}`;
    expect((await author.call('delete', way)).status).toBe(404);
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
      person.call('delete', `/deleted-courses/${id}?deletion=${A_DELETION}`),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
  }
});
