import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedGroup } from '../../__tests__/groups.js';
import { auditEvents } from '../../schema.js';
import { recordAllLearnersFile, recordLearnersFile } from '../learners-file.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

it('keeps who took the file of which course, the filter and how many, and nothing else', async () => {
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId);
  const courseId = await seedCourse(t.db, organisationId);
  const sloppy = { filter: 'late', rows: '3', names: ['Ada'] } as const;
  await recordLearnersFile(t.db, { organisationId, id, requestId: null }, courseId, sloppy);
  const record = { action: 'course.learners_exported', targetType: 'course', targetId: courseId };
  expect(await t.db.select().from(auditEvents)).toEqual([
    expect.objectContaining({ ...record, actorId: id, details: { filter: 'late', rows: '3' } }),
  ]);
  const wrong = { filter: 'late', rows: 'Ada' } as const;
  await expect(
    recordLearnersFile(t.db, { organisationId, id, requestId: null }, courseId, wrong),
  ).rejects.toThrow('expected a count');
});

it('keeps the id of the team or group it was for, and never a name', async () => {
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId);
  const courseId = await seedCourse(t.db, organisationId);
  const groupId = await seedGroup(t.db, organisationId);
  const actor = { organisationId, id, requestId: null };
  const file = { filter: 'all', rows: '3' } as const;
  await recordLearnersFile(t.db, actor, courseId, { ...file, groupId });
  const kept = await t.db.select().from(auditEvents).where(eq(auditEvents.actorId, id));
  expect(kept.map(({ details }) => details)).toEqual([{ ...file, groupId }]);
  for (const wrong of [{ groupId: 'March class' }, { unitId: 'Sales' }]) {
    await expect(recordLearnersFile(t.db, actor, courseId, { ...file, ...wrong })).rejects.toThrow(
      'expected an id',
    );
  }
});

it('keeps of a file with every course the same, and which team it was for', async () => {
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId);
  const unitId = await seedUnit(t.db, organisationId);
  const actor = { organisationId, id, requestId: null };
  await recordAllLearnersFile(t.db, actor, { filter: 'late', lines: '3', unitId });
  const sloppy = { filter: 'all', lines: '40', names: ['Ada'] } as const;
  await recordAllLearnersFile(t.db, actor, sloppy);
  const kept = await t.db.select().from(auditEvents).where(eq(auditEvents.actorId, id));
  const record = { action: 'enrolment.exported', targetType: 'organisation' };
  expect(kept).toHaveLength(2);
  expect(kept).toEqual(
    expect.arrayContaining(
      [
        { filter: 'late', lines: '3', unitId },
        { filter: 'all', lines: '40' },
      ].map((details) => expect.objectContaining({ ...record, targetId: organisationId, details })),
    ),
  );
  const wrong = { filter: 'late', lines: '3', unitId: 'Sales' } as const;
  await expect(recordAllLearnersFile(t.db, actor, wrong)).rejects.toThrow('expected an id');
});
