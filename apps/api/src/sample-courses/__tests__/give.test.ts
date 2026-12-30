import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as db from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { giveToEveryCompany, startReadyCourses } from '../give.js';
import { type SampleCourses } from '../settings.js';
import { readyCourse } from './ready-course.js';

vi.mock('@open-lms/db', async (importOriginal) => {
  const real = await importOriginal<typeof db>();
  return { ...real, unknownReadyCompanies: vi.fn(real.unknownReadyCompanies) };
});

const { courses } = db.schema;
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
  const oak = await seedOrganisation(t.db);
  const other = await seedOrganisation(t.db);
  const set: SampleCourses = [readyCourse('Water'), { ...readyCourse('Fire'), onlyFor: [oak] }];
  await giveToEveryCompany(t.db, set, log);
  expect(await titlesOf(oak)).toEqual(['Fire', 'Water']);
  expect(await titlesOf(other)).toEqual(['Water']);
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/Fire|onlyFor/);
});

it('logs an id that is no company once, and nothing of the course', async () => {
  const oak = await seedOrganisation(t.db);
  const nobody = crypto.randomUUID();
  const set: SampleCourses = [{ ...readyCourse('Fire'), onlyFor: [oak, nobody] }];
  const stop = startReadyCourses(t.db, set, log, 20);
  const warned = () => log.mock.calls.filter(([{ level }]) => level === 'warn');
  try {
    await vi.waitFor(() => expect(warned()).toHaveLength(1));
    // Several more passes, without a second warning.
    await new Promise((done) => setTimeout(done, 100));
  } finally {
    stop();
  }
  expect(warned()).toEqual([[expect.objectContaining({ organisationId: nobody })]]);
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/Fire|example\.org/);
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
    expect(await db.companiesMissingReadyCourses(t.db, [readyCourse('Fire')])).toEqual([]);
  });
});

it('keeps committed course installations in the job result when the company check fails', async () => {
  const [company, blocked] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  await t.db.execute(
    sql.raw(
      `alter table courses add constraint no_install check (organisation_id <> '${blocked}')`,
    ),
  );
  const set: SampleCourses = [{ ...readyCourse('Fire'), onlyFor: [company, blocked] }];
  const check = vi.mocked(db.unknownReadyCompanies);
  check.mockClear();
  check.mockRejectedValueOnce(new Error('Read failed'));
  const stop = startReadyCourses(t.db, set, log);
  try {
    await vi.waitFor(() => expect(check).toHaveBeenCalledOnce());
  } finally {
    await stop();
  }

  expect(await titlesOf(company)).toEqual(['Fire']);
  expect(await titlesOf(blocked)).toEqual([]);
  expect(await db.readJobs(t.db)).toMatchObject([
    { name: 'ready-made-courses', outcome: 'partly', failures: 2 },
  ]);
});
