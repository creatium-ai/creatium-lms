import { eq } from 'drizzle-orm';
import { seedPerson, type TestDb } from '../../../__tests__/test-db.js';
import { courses } from '../../../schema.js';
import { ACCEPT, seedAssignment } from '../../hand-ins/__tests__/assignment-seeds.js';
import { type Review } from '../../hand-ins/index.js';
import { correctGrade, findLessonToCorrect, type Correction } from '../index.js';

export const BETTER: Correction = { score: 85, reason: 'Marked again after a talk', seen: 0 };

/** Someone who opened an assignment of a course that is passed with 70%, and two trainers. */
export async function seedCorrectable(db: TestDb, org: string) {
  const a = await seedAssignment(db, org);
  await db
    .update(courses)
    .set({ gradesEnabled: true, gradePassPercent: 70 })
    .where(eq(courses.id, a.courseId));
  const trainer = await seedPerson(db, org, { status: 'active', displayName: 'Mira Stone' });
  const other = await seedPerson(db, org, { status: 'active', displayName: null });
  const of = { ...a.of, userId: a.userId, lessonId: a.items[0] };
  return {
    ...a,
    trainer,
    other,
    of,
    accepted: async (review: Partial<Review> = {}) =>
      a.review(await a.handedIn(), { ...ACCEPT, ...review }),
    read: (changes: Partial<typeof of> = {}) => findLessonToCorrect(db, { ...of, ...changes }),
    correct: (
      correction: Partial<Correction> = {},
      { by = trainer, ...changes }: Partial<typeof of> & { by?: string } = {},
    ) => {
      const actor = { organisationId: of.scope.organisationId, id: by, requestId: null };
      return correctGrade(db, actor, { ...of, ...changes, ...BETTER, ...correction });
    },
  };
}
