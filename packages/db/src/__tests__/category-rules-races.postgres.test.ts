import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCategoryRule } from '../category-rules/index.js';
import { enrol, renameCourseCategory, setPublished, updateCourse } from '../courses/index.js';
import { createEnrolmentRule } from '../enrolment-rules/index.js';
import { type Database } from '../sign-in.js';
import { seedCourse, unnamed } from './course-seeds.js';
import { standing } from './enrolment-rules.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from './test-db.js';

// Two writers at once need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 10;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('rules by category and by course, with two writers at once', () => {
  let pg: RealPostgres;
  let db: Database;
  let seeds: TestDb;
  let org: string;
  let userId: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'category_rules_races');
    db = pg.db as unknown as Database;
    seeds = pg.db as unknown as TestDb;
  }, 60_000);
  afterAll(() => pg?.close());

  beforeEach(async () => {
    org = await seedOrganisation(seeds);
    userId = await seedPerson(seeds, org, { status: 'active' });
  });

  const after = (courseId: string, afterCourseId: string) =>
    createEnrolmentRule(db, unnamed(org), {
      courseId,
      target: { kind: 'course', afterCourseId, enrolled: true },
    });
  const category = (name = 'Safety') =>
    createCategoryRule(db, unnamed(org), { category: name, target: { kind: 'organisation' } });

  it('saves only one of two rules that would make a circle', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const [a, b] = [await seedCourse(seeds, org), await seedCourse(seeds, org)];
      const saved = await Promise.all([after(a, b), after(b, a)]);
      expect(saved.map(({ status }) => status).sort()).toEqual(['circle', 'created']);
    }
  });

  it('misses nobody who is enrolled while the rule is saved', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const [a, b] = [await seedCourse(seeds, org), await seedCourse(seeds, org)];
      await Promise.all([after(b, a), enrol(db, { organisationId: org, userId, courseId: a })]);
      expect(await standing(seeds, b)).toEqual([userId]);
    }
  });

  it('misses no course that is published or moved while a category is given', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const name = `Safety ${round}`;
      await seedCourse(seeds, org, { category: name });
      const draft = await seedCourse(seeds, org, { category: name, published: false });
      const other = await seedCourse(seeds, org);
      await Promise.all([
        category(name),
        setPublished(db, unnamed(org), draft, true),
        updateCourse(db, unnamed(org), other, { category: name }),
      ]);
      expect(await standing(seeds, draft)).toEqual([userId]);
      expect(await standing(seeds, other)).toEqual([userId]);
    }
  });

  it('keeps the courses when a category is renamed while it is given', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const [from, to] = [`Old ${round}`, `New ${round}`];
      const one = await seedCourse(seeds, org, { category: from });
      const [given] = await Promise.all([
        category(from),
        renameCourseCategory(db, unnamed(org), { from, to }),
      ]);
      const expected = given.status === 'created' ? [userId] : [];
      expect(await standing(seeds, one)).toEqual(expected);
    }
  });
});
