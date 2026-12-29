import { AuditEventsPage, CourseList, ErrorBody, RenamedCategory } from '@open-lms/contracts';
import { seedCourse, seedOrganisation, stored } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const rename = (body: object, who = author) => who.call('patch', '/course-categories', body);
const add = (category: string, more: object = {}) => seedCourse(w.db, w.org, { category, ...more });
const errorOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error;
const inCategory = async (category: string) => {
  const res = await author.call('get', `/courses?category=${encodeURIComponent(category)}`);
  return CourseList.parse(res.body).items.length;
};

describe('PATCH /course-categories', () => {
  it('renames it for every course, and the list under the old name is empty', async () => {
    await add('Sales');
    await add('sales', { published: false });
    const res = await rename({ from: ' sales ', to: ' Field sales ' });
    expect(res.status).toBe(200);
    expect(RenamedCategory.parse(res.body)).toEqual({
      category: 'Field sales',
      courses: 2,
      merged: false,
    });
    expect([await inCategory('Sales'), await inCategory('field sales')]).toEqual([0, 2]);
  });

  it('asks before two become one: 409 with nothing changed, then with `merge` it does', async () => {
    await add('Safety');
    await add('Health');
    const asked = await rename({ from: 'Safety', to: 'health' });
    expect(asked.status).toBe(409);
    expect(errorOf(asked)).toMatchObject({ code: 'conflict', details: [{ path: 'body.to' }] });
    expect([await inCategory('Safety'), await inCategory('Health')]).toEqual([1, 1]);

    const merged = await rename({ from: 'Safety', to: 'health', merge: true });
    expect(merged.body).toEqual({ category: 'Health', courses: 1, merged: true });
    expect(await inCategory('Health')).toBe(2);
  });

  it('puts capital letters right without that question', async () => {
    await add('tax');
    const res = await rename({ from: 'tax', to: 'Tax' });
    expect([res.status, res.body]).toEqual([200, { category: 'Tax', courses: 1, merged: false }]);
  });

  it('answers 404 for one that no course of this company is in', async () => {
    const other = await seedOrganisation(w.db);
    const theirs = await seedCourse(w.db, other, { category: 'Only theirs' });
    const res = await rename({ from: 'Only theirs', to: 'Mine' });
    expect([res.status, errorOf(res).code]).toEqual([404, 'not_found']);
    expect((await stored.course(w.db, theirs)).category).toBe('Only theirs');
  });

  it.each([
    ['', 'empty'],
    ['x'.repeat(61), 'too long'],
  ])('names the field that is wrong: "%s"', async (to) => {
    const res = await rename({ from: 'Sales', to });
    expect(res.status).toBe(400);
    expect(errorOf(res).details?.map(({ path }) => path)).toEqual(['body.to']);
  });

  it('is only for people who manage courses', async () => {
    for (const role of ['learner', 'manager'] as const) {
      expect((await rename({ from: 'a', to: 'b' }, await w.actor([role]))).status).toBe(403);
    }
  });
});

describe('what is kept of a new name', () => {
  it('is a line in the log, without the names', async () => {
    await add('Quiet words');
    await rename({ from: 'Quiet words', to: 'Quieter words' });
    const line = w.logLines().findLast(({ msg }) => msg === 'course category renamed');
    expect(line).toMatchObject({ organisationId: w.org, courses: 1, merged: false });
    expect(JSON.stringify(w.logLines())).not.toMatch(/quiet/i);
  });

  it('is one record of the company, with both names and the number of courses', async () => {
    await add('Old name');
    await add('Old name');
    await rename({ from: 'Old name', to: 'New name' });
    const admin = await w.actor(['it_admin']);
    const page = await admin.call('get', '/audit-events?action=course.category_renamed');
    const [record] = AuditEventsPage.parse(page.body).items;
    expect(record).toMatchObject({
      actor: { id: author.id },
      subject: { type: 'organisation', id: w.org },
      details: { category: 'New name', previousCategory: 'Old name', courses: '2' },
    });
  });
});
