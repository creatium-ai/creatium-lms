import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openTestClient } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { fillLargeCompany } from '../fill/fill.js';
import { measureRead, percentile, Statements } from '../measure/measure.js';
import { READS } from '../measure/reads/index.js';
import { tableOf } from '../measure/report.js';
import { findSubjects, type Subjects } from '../measure/subjects.js';
import { OTHER, TINY, TODAY } from './companies.js';

describe('measuring the reads of a company', () => {
  const statements = new Statements();
  let client: Awaited<ReturnType<typeof openTestClient>>;
  let db: Database;
  let subjects: Subjects;

  beforeAll(async () => {
    client = await openTestClient();
    db = drizzle(client, { schema, logger: statements });
    await fillLargeCompany(db, { companies: [OTHER, TINY], today: TODAY });
    subjects = await findSubjects(db);
  });
  afterAll(() => client.close());

  it('asks about the largest company, wherever it comes', async () => {
    const large = await db.$count(schema.users);
    const { organisationId } = subjects.everyone;
    const people = await client.query<{ n: number }>(
      'select count(*)::int as n from users where organisation_id = $1',
      [organisationId],
    );
    expect(large).toBe(TINY.people + OTHER.people);
    expect(people.rows[0].n).toBe(TINY.people);
  });

  it.each(READS.map((read) => [read.name, read] as const))('reads %s', async (_name, read) => {
    const measured = await measureRead(read, { db, statements, subjects, runs: 2 });
    expect(measured.queries).toBeGreaterThan(0);
    expect(Number.isInteger(measured.queries)).toBe(true);
    expect(measured.p95).toBeGreaterThanOrEqual(measured.p50);
  });

  it('has a name of its own for each read', () => {
    expect(new Set(READS.map(({ name }) => name)).size).toBe(READS.length);
  });
});

describe('the figures of a read', () => {
  const times = Array.from({ length: 20 }, (_unused, at) => 20 - at);

  it('are the middle time, and the one only one run in twenty went over', () => {
    expect(percentile(times, 0.5)).toBe(10);
    expect(percentile(times, 0.95)).toBe(19);
    expect(percentile([7], 0.95)).toBe(7);
  });

  it('say which read is over its budget', () => {
    const row = { p50: 1, queries: 2, budgetMs: 100 };
    const [, slow, quick] = tableOf([
      { ...row, name: 'slow', p95: 100.1 },
      { ...row, name: 'quick', p95: 100 },
    ]);
    expect(slow).toMatch(/^slow .*OVER$/);
    expect(quick).not.toContain('OVER');
  });
});
