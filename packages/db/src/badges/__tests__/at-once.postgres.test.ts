import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedBadge } from '../../__tests__/badge-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  completeCourse,
  seedAssignment,
  seedPath,
  setCourses,
} from '../../__tests__/learning-paths.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { whileChanging } from '../../__tests__/while-changing.js';
import { enrolments } from '../../schema.js';
import { listMyBadges } from '../mine.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a path and its badge at once', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'badges');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  /** Badges come as the change is saved. This brings them before it, so that the other one waits. */
  async function andItsBadges(other: TestDb, change: Promise<unknown>): Promise<void> {
    await change;
    await other.execute(sql`set constraints all immediate`);
  }

  it('gives it for the last two courses, though neither sees the other when it starts', async () => {
    const organisationId = await seedOrganisation(db);
    const userId = await seedPerson(db, organisationId);
    const one = await seedCourse(db, organisationId);
    const two = await seedCourse(db, organisationId);
    const pathId = await seedPath(db, organisationId, [one, two]);
    await seedBadge(db, organisationId, { pathId });
    await seedAssignment(db, organisationId, pathId, { kind: 'person', userId });
    await whileChanging(
      pg,
      (other) => andItsBadges(other, completeCourse(other, userId, one)),
      () => completeCourse(db, userId, two),
    );
    expect(await listMyBadges(db, { organisationId, userId })).toHaveLength(1);
  });

  it('gives it when the last course is finished while the path is given', async () => {
    const organisationId = await seedOrganisation(db);
    const userId = await seedPerson(db, organisationId);
    const courseId = await seedCourse(db, organisationId);
    const pathId = await seedPath(db, organisationId, [courseId]);
    await seedBadge(db, organisationId, { pathId });
    await db.insert(enrolments).values({ organisationId, userId, courseId });
    const target = { kind: 'person', userId } as const;
    await whileChanging(
      pg,
      (other) => andItsBadges(other, seedAssignment(other, organisationId, pathId, target)),
      () => completeCourse(db, userId, courseId),
    );
    expect(await listMyBadges(db, { organisationId, userId })).toHaveLength(1);
  });

  it('gives it when the last course is finished while the other is taken out', async () => {
    const organisationId = await seedOrganisation(db);
    const userId = await seedPerson(db, organisationId);
    const one = await seedCourse(db, organisationId);
    const two = await seedCourse(db, organisationId);
    const pathId = await seedPath(db, organisationId, [one, two]);
    await seedBadge(db, organisationId, { pathId });
    await seedAssignment(db, organisationId, pathId, { kind: 'person', userId });
    await whileChanging(
      pg,
      (other) => andItsBadges(other, setCourses(other, organisationId, pathId, [one])),
      () => completeCourse(db, userId, one),
    );
    expect(await listMyBadges(db, { organisationId, userId })).toHaveLength(1);
  });
});
