import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { companiesMissingReadyCourses, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { giveToEveryCompany, startReadyCourses } from '../give.js';
import { type SampleCourses } from '../settings.js';
import { readyCourse } from './ready-course.js';

const { courses } = schema;
let t: OpenTestDb;
const log = vi.fn();

beforeEach(async () => {
  t = await openTestDb();
  log.mockClear();
});
afterEach(() => t.close());

const pass = () => giveToEveryCompany(t.db, [readyCourse('Fire'), readyCourse('Water')], log);
const titlesOf = async (company: string) =>
  (await t.db.select().from(courses).where(eq(courses.organisationId, company)))
    .map(({ title }) => title)
    .sort();

it('gives every company the courses, and a second pass changes nothing', async () => {
  const companies = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  await pass();
  for (const company of companies) {
    expect(await titlesOf(company)).toEqual(['Fire', 'Water']);
  }
  expect(log.mock.calls).toEqual([
    [{ level: 'info', msg: 'ready-made content added', companies: 2 }],
  ]);

  await t.db.delete(courses).where(eq(courses.title, 'Fire'));
  await pass();
  expect(await titlesOf(companies[0])).toEqual(['Water']);
  expect(log).toHaveBeenCalledTimes(1);
});

it('gives a named company more than the others, and says nothing of it in the log', async () => {
  const [oak] = await t.db
    .insert(schema.organisations)
    .values({ name: 'Oak', slug: 'oak-school' })
    .returning();
  const other = await seedOrganisation(t.db);
  const set: SampleCourses = [
    readyCourse('Water'),
    { ...readyCourse('Fire'), onlyFor: ['oak-school'] },
  ];
  await giveToEveryCompany(t.db, set, log);
  expect(await titlesOf(oak.id)).toEqual(['Fire', 'Water']);
  expect(await titlesOf(other)).toEqual(['Water']);
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/Fire|oak/);
});

it('goes on after a company that fails, and repairs that one on a later pass', async () => {
  const [broken, fine] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  await t.db.execute(
    sql.raw(`alter table courses add constraint no_oak check (organisation_id <> '${broken}')`),
  );
  await pass();
  expect(await titlesOf(broken)).toEqual([]);
  expect(await titlesOf(fine)).toEqual(['Fire', 'Water']);
  expect(log.mock.calls[0][0]).toMatchObject({ level: 'error', organisationId: broken });
  // Titles and links can be private, so the reason must not quote the row.
  expect(JSON.stringify(log.mock.calls)).not.toContain('Fire');

  await t.db.execute(sql`alter table courses drop constraint no_oak`);
  await pass();
  expect(await titlesOf(broken)).toEqual(['Fire', 'Water']);
});

it('starts at once, looks again for companies made since, and stops', async () => {
  const first = await seedOrganisation(t.db);
  const stop = startReadyCourses(t.db, [readyCourse('Fire')], log, 20);
  try {
    await vi.waitFor(async () => expect(await titlesOf(first)).toEqual(['Fire']));
    const later = await seedOrganisation(t.db);
    await vi.waitFor(async () => expect(await titlesOf(later)).toEqual(['Fire']));
  } finally {
    stop();
  }
  // Let a pass that is still running end before the database closes.
  await vi.waitFor(async () => {
    expect(await companiesMissingReadyCourses(t.db, [readyCourse('Fire')])).toEqual([]);
  });
});
