import { expect, it } from 'vitest';
import { CourseLearnersQuery, LearnersFileQuery } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  seedUnit,
} from '@open-lms/db/testing';
import { learnersFile } from '../learners-file.js';
import { learnersPage } from '../learners-page.js';

it('matches the manager list for the default and four-column CSV with status filters', async () => {
  const { db, close } = await openTestDb();
  try {
    const organisationId = await seedOrganisation(db);
    const courseId = await seedCourse(db, organisationId);
    const orgUnitId = await seedUnit(db, organisationId, { name: 'Sales' });
    const scope = { organisationId, units: [orgUnitId] };
    for (const displayName of ['Ada', 'Bo', 'Cy']) {
      const userId = await seedPerson(db, organisationId, { displayName, status: 'active' });
      await db.insert(schema.orgUnitMembers).values({ organisationId, orgUnitId, userId });
      const completedAt = displayName === 'Bo' ? new Date() : null;
      const [row] = await db
        .insert(schema.enrolments)
        .values({ organisationId, userId, courseId, completedAt })
        .returning();
      // Opening the course counts even before any progress is reported.
      if (displayName === 'Ada') {
        await db.insert(schema.attempts).values({
          organisationId,
          enrolmentId: row.id,
          timeSpentSeconds: 125,
          lastActivityAt: new Date('2026-03-02T09:10:11Z'),
        });
      }
    }

    const query = { status: 'not_started' };
    const page = await learnersPage(db, { scope, courseId, ...CourseLearnersQuery.parse(query) });
    expect(page.items.map((item) => item.displayName)).toEqual(['Cy']);
    const file = await learnersFile(db, { scope, courseId, ...LearnersFileQuery.parse(query) });
    expect(file.csv.trimEnd().split('\r\n').slice(1)).toEqual([
      expect.stringMatching(/^"Cy","Sales","Not started",/),
    ]);

    const filter = { status: 'not_finished', unitId: orgUnitId };
    const report = await learnersPage(db, {
      scope,
      courseId,
      ...CourseLearnersQuery.parse(filter),
    });
    const fields = 'name,status,timeSpentSeconds,lastActivityAt';
    const selected = await learnersFile(db, {
      scope,
      courseId,
      ...LearnersFileQuery.parse({ ...filter, fields }),
    });
    expect(selected.rows).toBe(2);
    expect(selected.csv.trimEnd().split('\r\n')).toEqual([
      '\ufeff"Name","Status","Time spent (seconds)","Last activity (UTC)"',
      ...report.items.map(({ displayName, attempt }) =>
        [
          displayName,
          attempt ? 'In progress' : 'Not started',
          attempt?.timeSpentSeconds ?? '',
          attempt?.lastActivityAt ?? '',
        ]
          .map((value) => `"${value}"`)
          .join(','),
      ),
    ]);
  } finally {
    await close();
  }
});
