import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { loadSampleData } from '../../sample-data/load.js';
import * as schema from '../../schema.js';
import { deleteCourse } from '../delete.js';
import {
  companiesMissingReadyCourses,
  firstReadyCourse,
  giveReadyCourses,
  hasReadyCourses,
} from '../give-ready-courses.js';
import { type ReadyCourse } from '../ready-courses.js';

const { auditEvents, courseItems, courseModules, courses, libraryItems, organisations } = schema;
const ready = (title: string): ReadyCourse => ({
  title,
  description: null,
  category: null,
  objectives: [],
  modules: [
    {
      title: 'Lessons',
      items: [{ type: 'video', title, description: null, url: `https://example.org/${title}` }],
    },
  ],
});
const SET: [ReadyCourse, ReadyCourse] = [ready('Fire'), ready('Water')];
let t: OpenTestDb;
let oak: string;
let pine: string;

beforeEach(async () => {
  t = await openTestDb();
  oak = await seedOrganisation(t.db);
  pine = await seedOrganisation(t.db);
});
afterEach(() => t.close());

const install = (organisationId: string) => ({ organisationId, id: null, requestId: null });
const give = (company: string, set = SET) => giveReadyCourses(t.db, install(company), set);
const coursesOf = (company: string) =>
  t.db.select().from(courses).where(eq(courses.organisationId, company)).orderBy(courses.title);
const titlesOf = async (company: string) => (await coursesOf(company)).map(({ title }) => title);

it('gives one company its courses, published and assigned to nobody, and no other company', async () => {
  expect(await give(oak)).toBe(true);

  expect(await coursesOf(oak)).toMatchObject([
    { title: 'Fire', published: true },
    { title: 'Water', published: true },
  ]);
  expect(await t.db.select().from(schema.enrolments)).toEqual([]);
  expect(await t.db.select().from(schema.enrolmentRules)).toEqual([]);
  for (const table of [courses, courseModules, courseItems, libraryItems, auditEvents]) {
    const rows = await t.db.select({ company: table.organisationId }).from(table);
    expect(new Set(rows.map(({ company }) => company))).toEqual(new Set([oak]));
  }
  // The install did it, not a person.
  const events = await t.db.select().from(auditEvents);
  expect(events.every(({ actorId }) => actorId === null)).toBe(true);
  expect(events.filter(({ action }) => action === 'course.created')).toHaveLength(2);
  expect(await companiesMissingReadyCourses(t.db, SET)).toEqual([pine]);
});

it('keeps two companies apart: each has rows of its own', async () => {
  await give(oak);
  await give(pine);
  const [mine, theirs] = [await coursesOf(oak), await coursesOf(pine)];
  expect(theirs.map(({ title }) => title)).toEqual(mine.map(({ title }) => title));
  expect(theirs.map(({ id }) => id)).not.toEqual(mine.map(({ id }) => id));

  expect(await deleteCourse(t.db, install(oak), mine[0].id)).toBe('deleted');
  expect(await titlesOf(oak)).toEqual(['Water']);
  expect(await titlesOf(pine)).toEqual(['Fire', 'Water']);
  expect((await firstReadyCourse(t.db, pine, SET))?.id).toBe(theirs[0].id);
});

it('gives them once: a deleted or renamed course stays that way', async () => {
  await give(oak);
  const [fire, water] = await coursesOf(oak);
  await deleteCourse(t.db, install(oak), fire.id);
  await t.db.update(courses).set({ title: 'Our pool' }).where(eq(courses.id, water.id));

  expect(await give(oak)).toBe(false);
  expect(await titlesOf(oak)).toEqual(['Our pool']);
  // The first one left is the one to open, whatever it is called now.
  expect((await firstReadyCourse(t.db, oak, SET))?.id).toBe(water.id);
  await deleteCourse(t.db, install(oak), water.id);
  expect(await firstReadyCourse(t.db, oak, SET)).toBeUndefined();
});

const only = (title: string, ...onlyFor: string[]): ReadyCourse => ({ ...ready(title), onlyFor });
const call = (company: string, slug: string) =>
  t.db.update(organisations).set({ slug }).where(eq(organisations.id, company));

it('gives a course that names companies to those only', async () => {
  await call(oak, 'oak-school');
  await call(pine, 'pine-school');
  const birch = await seedOrganisation(t.db);
  const set: [ReadyCourse, ReadyCourse] = [only('Fire', 'oak-school'), ready('Water')];
  for (const company of [oak, pine, birch]) {
    expect(await give(company, set)).toBe(true);
  }
  expect(await titlesOf(oak)).toEqual(['Fire', 'Water']);
  expect(await titlesOf(pine)).toEqual(['Water']);
  // One without an address is never named.
  expect(await titlesOf(birch)).toEqual(['Water']);
  expect(await companiesMissingReadyCourses(t.db, set)).toEqual([]);

  const named: [ReadyCourse] = [only('Fire', 'oak-school')];
  expect(await hasReadyCourses(t.db, oak, named)).toBe(true);
  expect(await hasReadyCourses(t.db, pine, named)).toBe(false);
  expect(await hasReadyCourses(t.db, birch, named)).toBe(false);
});

it('gives a course once it is for the company too, and brings back nothing else', async () => {
  await call(oak, 'oak-school');
  await call(pine, 'pine-school');
  const set = (...companies: string[]): [ReadyCourse, ReadyCourse] => [
    ready('Water'),
    only('Fire', ...companies),
  ];
  await give(oak, set('oak-school'));
  await give(pine, set('oak-school'));
  await t.db.delete(courses).where(eq(courses.title, 'Water'));

  const wider = set('oak-school', 'pine-school');
  expect(await companiesMissingReadyCourses(t.db, wider)).toEqual([pine]);
  expect(await give(oak, wider)).toBe(false);
  expect(await give(pine, wider)).toBe(true);
  expect(await titlesOf(pine)).toEqual(['Fire']);
  // Taking a company off the list takes nothing away from it.
  expect(await give(pine, set('oak-school'))).toBe(false);
  expect(await titlesOf(pine)).toEqual(['Fire']);
});

it('gives them once to two callers at the same moment', async () => {
  expect((await Promise.all([give(oak), give(oak)])).sort()).toEqual([false, true]);
  expect(await titlesOf(oak)).toEqual(['Fire', 'Water']);
});

it('leaves nothing behind when it fails, so that it can be tried again', async () => {
  await expect(give(oak, [ready('Fire'), ready('')])).rejects.toThrow();
  expect(await coursesOf(oak)).toEqual([]);
  expect(await companiesMissingReadyCourses(t.db, SET)).toEqual([oak, pine]);
  expect(await give(oak)).toBe(true);
});

it('waits for a closed company to open, and never lists the sample organisation', async () => {
  await loadSampleData(t.db, { people: 50, today: new Date('2026-12-21T00:00:00Z') });
  const closed = (closedAt: Date | null) =>
    t.db.update(organisations).set({ closedAt }).where(eq(organisations.id, oak));
  await closed(new Date());
  expect(await companiesMissingReadyCourses(t.db, SET)).toEqual([pine]);
  expect(await give(oak)).toBe(false);
  await closed(null);
  expect(await companiesMissingReadyCourses(t.db, SET)).toEqual([oak, pine]);
});
