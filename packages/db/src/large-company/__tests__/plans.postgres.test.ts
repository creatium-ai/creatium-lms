import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { fillLargeCompany } from '../fill/fill.js';
import { Statements } from '../measure/measure.js';
import { READS } from '../measure/reads/index.js';
import { findSubjects, type Subjects } from '../measure/subjects.js';
import { type Company } from '../size.js';
import { TINY, TODAY } from './companies.js';
import { readWhole, stepsOf, timesRead } from './plans.js';

const url = process.env.TEST_POSTGRES_URL;

// Enough that reading all attempts costs more than looking up those of one page.
const MIDDLE: Company = {
  ...TINY,
  people: 2_000,
  divisions: 5,
  departmentsEach: 4,
  courses: 80,
  modulesEach: 3,
  coursesOffered: 11,
};

// The people of a page, and the courses of a path: what a read may go back for one by one.
const PAGE = 50;

it.runIf(process.env.CI)('has a real Postgres to run against in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('the plans of the reads that were slow for a large company', () => {
  let real: RealPostgres;
  let db: Database;
  let subjects: Subjects;
  const statements = new Statements();

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'large_company_plans');
    db = drizzle(real.pool, { schema, logger: statements });
    await fillLargeCompany(db, { companies: [MIDDLE], today: TODAY });
    subjects = await findSubjects(db);
  }, 300_000);
  afterAll(() => real.close());

  const askedBy = async (name: string) => {
    const read = READS.find((each) => each.name === name);
    statements.asked.length = 0;
    await read?.run(db, subjects);
    return [...statements.asked];
  };

  it.each([
    ['people: first page', 6],
    ['people: search for a name', 6],
    ['people: manager of a division', 6],
    ['analytics: lessons of a course', 2],
  ])('%s: never reads every attempt, in %i statements at most', async (name, most) => {
    const asked = await askedBy(name);
    expect(asked.length).toBeLessThanOrEqual(most);
    expect(readWhole(await stepsOf(real.pool, asked))).not.toContain('attempts');
  });

  it.each(['learning path: counts', 'learning path: counts, manager of a division'])(
    '%s: reads the courses of the path once, not once for each learner',
    async (name) => {
      const asked = await askedBy(name);
      expect(asked).toHaveLength(1);
      const steps = await stepsOf(real.pool, asked);
      expect(timesRead(steps, 'learning_path_courses')).toBeLessThan(PAGE);
      expect(timesRead(steps, 'courses')).toBeLessThan(PAGE);
    },
  );
});
