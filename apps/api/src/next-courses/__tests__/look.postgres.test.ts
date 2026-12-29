import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Database } from '@open-lms/db';
import {
  finishCourse,
  openRealPostgres,
  seedCourse,
  seedOrganisation,
  seedPerson,
  seedRule,
  standing,
  type RealPostgres,
  type TestDb,
} from '@open-lms/db/testing';
import { looksIn } from '../look.js';

const url = process.env.TEST_POSTGRES_URL;
const FIVE_DAYS = 5 * 24 * 3600 * 1000;

// PGlite has one connection, so nobody else can hold the lock of a company's rules there.
describe.skipIf(!url)('the look for missed courses, on real Postgres', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'next_courses_look');
    db = pg.db as unknown as TestDb;
  });
  afterAll(async () => {
    await pg.close();
  });

  it('gives an old one once the rules are free, after a first look that found them busy', async () => {
    const organisationId = await seedOrganisation(db);
    const first = await seedCourse(db, organisationId);
    const next = await seedCourse(db, organisationId);
    await seedRule(db, organisationId, next, { kind: 'course', afterCourseId: first });
    const userId = await seedPerson(db, organisationId, { status: 'active' });
    const completedAt = new Date(Date.now() - FIVE_DAYS);
    await finishCourse(db, { organisationId, userId, courseId: first }, { completedAt });
    const look = looksIn(pg.db as unknown as Database, vi.fn());

    const holder = await pg.pool.connect();
    await holder.query('begin');
    await holder.query('select enrolment_rules_lock($1)', [organisationId]);
    await look();
    await look();
    expect(await standing(db, next)).toEqual([]);
    await holder.query('commit');
    holder.release();
    await look();

    expect(await standing(db, next)).toEqual([userId]);
  });
});
