import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { LaunchResponse, MyLearningSummary } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { sharedMembers } from '../../__tests__/shared-member.js';

const member = sharedMembers();
type Call = Awaited<ReturnType<Awaited<ReturnType<typeof member>>['session']>>;

async function summary(call: Call, organisationId: string) {
  const answer = await call(organisationId, 'get', '/me/progress/summary').expect(200);
  return MyLearningSummary.parse(answer.body);
}

function expectCompleted(result: MyLearningSummary, courseId: string) {
  expect(result.courses).toMatchObject({ total: 1, completed: 1, notStarted: 0, inProgress: 0 });
  expect(result.recent).toMatchObject([{ courseId, state: 'completed' }]);
}

function expectUnstarted(result: MyLearningSummary) {
  expect(result.courses).toMatchObject({ total: 1, completed: 0, notStarted: 1, inProgress: 0 });
  expect(result.recent).toEqual([]);
}

it('keeps learner completion and progress separate when one account switches companies', async () => {
  const { first, second, db, session } = await member([[], []]);
  const firstCourse = await seedCourse(db, first.org);
  const secondCourse = await seedCourse(db, second.org);
  const [firstEnrolment] = await db
    .insert(schema.enrolments)
    .values([
      { organisationId: first.org, userId: first.id, courseId: firstCourse },
      { organisationId: second.org, userId: second.id, courseId: secondCourse },
    ])
    .returning();
  const call = await session();
  const launched = await call(first.org, 'post', `/me/courses/${firstCourse}/launch`).expect(200);
  const { attempt } = LaunchResponse.parse(launched.body);
  const complete = `/me/attempts/${attempt.attemptId}/complete`;
  const attempts = () =>
    db.select().from(schema.attempts).where(eq(schema.attempts.id, attempt.attemptId));

  await call(second.org, 'post', complete).expect(404);
  expect(await attempts()).toMatchObject([
    { organisationId: first.org, enrolmentId: firstEnrolment.id, completedAt: null },
  ]);
  await call(first.org, 'post', complete).expect(200);
  await call(second.org, 'get', `/me/progress?courseId=${firstCourse}`).expect(404);
  expectUnstarted(await summary(call, second.org));
  expectCompleted(await summary(call, first.org), firstCourse);

  const [firstTab, secondTab] = await Promise.all([
    summary(call, first.org),
    summary(call, second.org),
  ]);
  expectCompleted(firstTab, firstCourse);
  expectUnstarted(secondTab);
  expect(await db.select().from(schema.attempts)).toMatchObject([
    { id: attempt.attemptId, organisationId: first.org, completedAt: expect.any(Date) },
  ]);
});
