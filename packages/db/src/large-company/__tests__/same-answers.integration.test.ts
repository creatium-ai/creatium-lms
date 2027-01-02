import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openTestDb, seedUnit, type OpenTestDb } from '../../__tests__/test-db.js';
import { LEARNER_STATUSES } from '../../courses/learner-status.js';
import { lessonReport } from '../../courses/lesson-report.js';
import { rowsOf } from '../../courses/raw.js';
import { pathCounts } from '../../learning-paths/index.js';
import { learningOf } from '../../people/index.js';
import { type UnitScope } from '../../unit-scope.js';
import { fillLargeCompany } from '../fill/fill.js';
import { findSubjects, type Subjects } from '../measure/subjects.js';
import { OTHER, TINY, TODAY } from './companies.js';
import { addCorners, CORNERS, countOf } from './corners.js';
import { lessonReportBefore } from './reference/lessons.js';
import { learningBefore, pathCountsBefore } from './reference/people-and-paths.js';

const SCOPES = [
  'the whole company',
  'a manager of a division',
  'a manager of a team',
  'a manager of two units, one inside the other',
  'a manager of an empty unit',
  'the other company',
] as const;

describe('the reads that were made faster answer as they did before', () => {
  let t: OpenTestDb;
  let subjects: Subjects;
  let scopes: Record<(typeof SCOPES)[number], UnitScope>;

  const ids = async (query: ReturnType<typeof sql>): Promise<string[]> =>
    (await rowsOf<{ id: string }>(t.db, query)).map(({ id }) => id);

  beforeAll(async () => {
    t = await openTestDb();
    await fillLargeCompany(t.db, { companies: [TINY, OTHER], today: TODAY });
    await addCorners(t.db);
    subjects = await findSubjects(t.db);
    const { everyone, ofDivision, ofTeam } = subjects;
    const { organisationId } = everyone;
    const [other] = await ids(
      sql`select id from organisations where id <> ${organisationId}::uuid`,
    );
    const empty = await seedUnit(t.db, organisationId, { name: 'Nobody yet' });
    const both = [...(ofDivision.units as string[]), ...(ofTeam.units as string[])];
    scopes = {
      'the whole company': everyone,
      'a manager of a division': ofDivision,
      'a manager of a team': ofTeam,
      'a manager of two units, one inside the other': { organisationId, units: both },
      'a manager of an empty unit': { organisationId, units: [empty] },
      'the other company': { organisationId: other, units: 'all' },
    };
  });
  afterAll(() => t.close());

  it.each(CORNERS)('has %s', async (corner) => {
    expect(await countOf(t.db, corner)).toBeGreaterThan(0);
  });

  it.each(SCOPES)('how far each person is, for %s', async (name) => {
    const scope = scopes[name];
    const people = await ids(sql`select id from users order by id`);
    const before = await learningBefore(t.db, scope.organisationId, people);
    const now = await learningOf(t.db, scope, people);

    expect(now.size > 0).toBe(name !== 'a manager of an empty unit');
    for (const [id, { lastActiveAt: _at, ...standing }] of now) {
      expect(standing).toEqual(before.get(id) ?? { given: 0, done: 0, inProgress: 0 });
    }
  });

  it.each(SCOPES)('the counts of every path, for %s', async (name) => {
    const scope = scopes[name];
    for (const path of await ids(sql`select id from learning_paths order by id`)) {
      expect(await pathCounts(t.db, scope, path)).toEqual(
        await pathCountsBefore(t.db, scope, path),
      );
    }
  });

  it.each(SCOPES)('the lessons of every course in their order, for %s', async (name) => {
    const scope = scopes[name];
    for (const courseId of await ids(sql`select id from courses order by id`)) {
      const asked = { scope, courseId };
      expect(await lessonReport(t.db, asked)).toEqual(await lessonReportBefore(t.db, asked));
    }
  });

  it('the lessons of a course, by status, unit and group', async () => {
    const { everyone: scope, course: courseId, division: unitId, group: groupId } = subjects;
    for (const status of LEARNER_STATUSES) {
      for (const among of [{}, { unitId }, { groupId }]) {
        const asked = { scope, courseId, status, ...among };
        expect(await lessonReport(t.db, asked)).toEqual(await lessonReportBefore(t.db, asked));
      }
    }
  });
});
