import {
  SPREADSHEET_LIMITS,
  SpreadsheetCheckResponse,
  SpreadsheetQuery,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedCourse, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { localRequest } from '../../__tests__/local-request.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerCourseSpreadsheet } from '../../routes/course-spreadsheet.js';

let t: OpenTestDb;
let org: string;
let app: ReturnType<typeof testApp>['app'];
const path = '/courses/spreadsheet';
const csv = (...titles: string[]) =>
  [
    'course,lesson,address',
    ...titles.map((title) => `${title},Intro,https://example.test/start`),
  ].join('\n');
const file = csv('Navigation', 'Weather');

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const author = await seedPrincipal(t, org, 'author');
  app = testApp((api) => registerCourseSpreadsheet(api, () => t.db), signedInAs(author)).app;
});
afterAll(() => t.close());

const send = (suffix: string, text: string) =>
  localRequest(app, 'post', path + suffix, Buffer.from(text), { 'content-type': 'text/csv' });
const check = async (text: string) => {
  const reply = await send('/check', text);
  expect(reply.status).toBe(200);
  return SpreadsheetCheckResponse.parse(reply.body);
};
const submit = async (text: string) => {
  const query = SpreadsheetQuery.parse((await check(text)).checked);
  return (body: string) => send(`?send=${query.send}&seen=${query.seen}`, body);
};
const drafts = () => t.db.$count(schema.courses, eq(schema.courses.organisationId, org));

it('warns only on the matching title when a file mixes new and existing courses', async () => {
  await seedCourse(t.db, org, { title: 'WEATHER' });
  expect((await check(file)).courses).toMatchObject([
    { title: 'Navigation', exists: false },
    { title: 'Weather', exists: true },
  ]);
});

it('limits the preview to the courses that fit but still reports faults beyond them', async () => {
  const count = SPREADSHEET_LIMITS.courses;
  const titles = Array.from({ length: count }, (_, at) => `Course ${at + 1}`);
  const preview = await check(`${csv(...titles)}\nExtra,Intro,`);
  expect(preview.courses.map(({ title }) => title)).toEqual(titles);
  expect(preview.faults).toEqual([
    { line: count + 2, column: 'course', reason: 'too_many_courses' },
    { line: count + 2, column: 'address', reason: 'missing' },
  ]);
  expect(preview.checked).toBeUndefined();
});

it('refuses a changed lesson on retry even after the original file succeeded', async () => {
  const save = await submit(file);
  expect((await save(file)).status).toBe(200);
  expect(await save(file.replace('/start', '/different'))).toMatchObject({
    status: 409,
    body: { error: { code: 'conflict' } },
  });
  expect(await drafts()).toBe(2);
});

it('makes no drafts if the author lost permission after the preview', async () => {
  const save = await submit(file);
  await t.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.organisationId, org));
  expect(await save(file)).toMatchObject({ status: 403, body: { error: { code: 'forbidden' } } });
  expect(await drafts()).toBe(0);
});

it('points to the whole row for extra cells and to the specific cell for a missing address', async () => {
  const save = await submit(file);
  const reply = await save(`${file},extra\nTides,Intro,`);
  expect(reply).toMatchObject({
    status: 400,
    body: { error: { details: [{ path: 'line.3' }, { path: 'line.4.address' }] } },
  });
  expect(await drafts()).toBe(0);
});
