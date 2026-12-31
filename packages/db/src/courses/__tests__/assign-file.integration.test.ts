import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { auditEvents, enrolments } from '../../schema.js';
import { heldAmong } from '../assign-file.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const idOf = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [EARLY, LATE] = [new Date('2026-12-01T10:00:00Z'), new Date('2026-12-02T10:00:00Z')];

it('names the last removal of each course where the course is not theirs by hand', async () => {
  const { db } = t;
  const organisationId = await seedOrganisation(db);
  const other = await seedOrganisation(db);
  const [ana, ben] = [await seedPerson(db, organisationId), await seedPerson(db, organisationId)];
  const [fire, water, air] = [
    await seedCourse(db, organisationId, { title: 'Fire' }),
    await seedCourse(db, organisationId, { title: 'Water' }),
    await seedCourse(db, organisationId, { title: 'Air' }),
  ];
  await db.insert(enrolments).values([
    { organisationId, userId: ana, courseId: fire, removedAt: LATE },
    { organisationId, userId: ana, courseId: water, byHand: false },
    { organisationId, userId: ana, courseId: air },
    { organisationId, userId: ben, courseId: fire, byHand: false },
  ]);
  const removal = (n: number, targetId: string, courseId: string, createdAt: Date) => ({
    ...{ id: idOf(n), organisationId, targetId, createdAt, details: { courseId } },
    ...{ action: 'enrolment.removed', targetType: 'person' },
  });
  await db
    .insert(auditEvents)
    .values([
      removal(9, ana, fire, EARLY),
      removal(2, ana, fire, LATE),
      removal(3, ana, fire, LATE),
      removal(4, ana, water, EARLY),
      removal(5, ana, air, LATE),
      { ...removal(6, ana, water, LATE), action: 'enrolment.added' },
      { ...removal(7, ana, water, LATE), organisationId: other },
    ]);

  const asked = [fire, water, air].flatMap((courseId) => [
    { userId: ana, courseId },
    { userId: ben, courseId },
  ]);
  const held = await heldAmong(db, organisationId, asked);

  const last = held.map(({ userId, courseId, lastRemoval }) => [userId, courseId, lastRemoval]);
  expect(last).toHaveLength(4);
  expect(last).toEqual(
    expect.arrayContaining([
      [ana, fire, idOf(3)],
      [ana, water, idOf(4)],
      [ana, air, null],
      [ben, fire, null],
    ]),
  );
});
