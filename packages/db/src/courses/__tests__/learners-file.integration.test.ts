import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { auditEvents } from '../../schema.js';
import { recordLearnersFile } from '../learners-file.js';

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
