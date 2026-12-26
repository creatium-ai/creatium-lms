import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { loadSampleData } from '../../sample-data/load.js';
import * as schema from '../../schema.js';
import { deleteCourse } from '../delete.js';
import { notDeleted } from '../not-deleted.js';
import {
  companiesMissingReadyCourses,
  firstReadyCourse,
  giveReadyCourses,
  hasReadyCourses,
  unknownReadyCompanies,
} from '../give-ready-courses.js';
import { addReadyCourses, type ReadyCourse } from '../ready-courses.js';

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
  t.db
    .select()
    .from(courses)
    .where(and(eq(courses.organisationId, company), notDeleted))
    .orderBy(courses.title);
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

it('gives a course that names companies to those only', async () => {
  const set: [ReadyCourse, ReadyCourse] = [only('Fire', oak), ready('Water')];
  for (const company of [oak, pine]) {
    expect(await give(company, set)).toBe(true);
  }
  expect(await titlesOf(oak)).toEqual(['Fire', 'Water']);
  expect(await titlesOf(pine)).toEqual(['Water']);
  expect(await companiesMissingReadyCourses(t.db, set)).toEqual([]);

  const named: [ReadyCourse] = [only('Fire', oak)];
  expect(hasReadyCourses(oak, named)).toBe(true);
  expect(hasReadyCourses(pine, named)).toBe(false);
});

it('gives nothing to a company whose address is what a course names', async () => {
  await t.db.update(organisations).set({ slug: 'oak-school' }).where(eq(organisations.id, pine));
  const named: [ReadyCourse] = [only('Fire', 'oak-school')];
  expect(await give(pine, named)).toBe(false);
  expect(await titlesOf(pine)).toEqual([]);
});

it('finds the ids that are no company, each once, and never a closed one', async () => {
  const nobody = crypto.randomUUID();
  await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, pine));
  const set: [ReadyCourse, ReadyCourse] = [only('Fire', oak, nobody), only('Water', pine, nobody)];
  expect(await unknownReadyCompanies(t.db, set)).toEqual([nobody]);
  expect(await unknownReadyCompanies(t.db, SET)).toEqual([]);
});

it('counts a course that setup added before the upgrade, also one deleted since', async () => {
  // How the version before this one added them: nothing was noted on the company.
  await addReadyCourses(t.db, install(oak), [SET[0]]);
  const [fire] = await coursesOf(oak);
  await deleteCourse(t.db, install(oak), fire.id);

  expect(await companiesMissingReadyCourses(t.db, SET)).toEqual([oak, pine]);
  expect(await give(oak)).toBe(true);
  expect(await titlesOf(oak)).toEqual(['Water']);
  expect(await companiesMissingReadyCourses(t.db, SET)).toEqual([pine]);
  // Another company's courses say nothing of this one.
  expect(await give(pine)).toBe(true);
  expect(await titlesOf(pine)).toEqual(['Fire', 'Water']);
});

it('only notes the courses when a company had them all, and gives nothing', async () => {
  await addReadyCourses(t.db, install(oak), SET);
  await t.db.delete(courses).where(eq(courses.organisationId, oak));
  expect(await give(oak)).toBe(false);
  expect(await titlesOf(oak)).toEqual([]);
  expect(await companiesMissingReadyCourses(t.db, SET)).toEqual([pine]);
});

it('gives a course once it is for the company too, and brings back nothing else', async () => {
  const set = (...companies: string[]): [ReadyCourse, ReadyCourse] => [
    ready('Water'),
    only('Fire', ...companies),
  ];
  await give(oak, set(oak));
  await give(pine, set(oak));
  await t.db.delete(courses).where(eq(courses.title, 'Water'));

  const wider = set(oak, pine);
  expect(await companiesMissingReadyCourses(t.db, wider)).toEqual([pine]);
  expect(await give(oak, wider)).toBe(false);
  expect(await give(pine, wider)).toBe(true);
  expect(await titlesOf(pine)).toEqual(['Fire']);
  // Taking a company off the list takes nothing away from it.
  expect(await give(pine, set(oak))).toBe(false);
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
