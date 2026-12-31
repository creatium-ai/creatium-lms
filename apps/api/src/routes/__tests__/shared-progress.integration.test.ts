import { inArray } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { LaunchResponse, MyLearningSummary } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse } from '@open-lms/db/testing';
import { sharedMembers } from '../../__tests__/shared-member.js';

const member = sharedMembers();
type Call = Awaited<ReturnType<Awaited<ReturnType<typeof member>>['session']>>;
type Membership = Awaited<ReturnType<typeof member>>;

async function enrol(db: Membership['db'], { org, id }: Membership['first']) {
  const courseId = await seedCourse(db, org);
  const [row] = await db
    .insert(schema.enrolments)
    .values({ organisationId: org, userId: id, courseId })
    .returning({ id: schema.enrolments.id });
  return { courseId, enrolmentId: row.id };
}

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
  const { courseId: firstCourse, enrolmentId: firstEnrolment } = await enrol(db, first);
  const { enrolmentId: secondEnrolment } = await enrol(db, second);
  const call = await session();
  const launched = await call(first.org, 'post', `/me/courses/${firstCourse}/launch`).expect(200);
  const { attempt } = LaunchResponse.parse(launched.body);
  const complete = `/me/attempts/${attempt.attemptId}/complete`;
  const attempts = () =>
    db
      .select()
      .from(schema.attempts)
      .where(inArray(schema.attempts.enrolmentId, [firstEnrolment, secondEnrolment]));

  await call(second.org, 'post', complete).expect(404);
  expect(await attempts()).toMatchObject([
    { organisationId: first.org, enrolmentId: firstEnrolment, completedAt: null },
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
  expect(await attempts()).toMatchObject([
    { id: attempt.attemptId, organisationId: first.org, completedAt: expect.any(Date) },
  ]);
});
