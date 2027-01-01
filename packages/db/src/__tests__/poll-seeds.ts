import { randomUUID } from 'node:crypto';
import { attempts, enrolments, pollAnswers, type PollJson } from '../schema.js';
import { seedCourse } from './course-seeds.js';
import { seedItem, seedModule } from './module-seeds.js';
import { type TestDb } from './test-db.js';

export const pollOf = (changes: Partial<PollJson> = {}): PollJson => ({
  question: 'What would help you most?',
  options: [
    { id: randomUUID(), text: 'Practice calls' },
    { id: randomUUID(), text: 'A checklist' },
  ],
  many: false,
  showResults: 'after_answer',
  withNames: false,
  ...changes,
});

/** A lesson that asks this. */
export const pollItem = (poll: PollJson) =>
  ({
    kind: 'poll',
    title: poll.question,
    contentUrl: null,
    completionRule: 'on_answer',
    poll,
  }) as const;

interface Answered {
  courseId: string;
  itemId: string;
  attemptId: string;
}

/** A course of one poll, which this person finished with its first answer. */
export async function seedAnsweredPoll(
  db: TestDb,
  { organisationId, userId }: { organisationId: string; userId: string },
  poll: PollJson,
): Promise<Answered> {
  const none = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
  const courseId = await seedCourse(db, organisationId, none);
  const module = await seedModule(db, { organisationId, courseId });
  const itemId = await seedItem(db, module, 0, pollItem(poll));
  const [enrolment] = await db
    .insert(enrolments)
    .values({ organisationId, userId, courseId })
    .returning();
  const done = { organisationId, enrolmentId: enrolment.id, completedAt: new Date() };
  // The first attempt is of the course, and those of its lessons come after it.
  const [, attempt] = await db
    .insert(attempts)
    .values([done, { ...done, itemId, number: 2 }])
    .returning();
  const optionIds = [poll.options[0].id];
  await db.insert(pollAnswers).values({ attemptId: attempt.id, organisationId, optionIds });
  return { courseId, itemId, attemptId: attempt.id };
}
