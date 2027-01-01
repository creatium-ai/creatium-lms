import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { sendIfDue } from '../../notifications/send.js';
import { attempts, enrolments, notificationPeople, notifications } from '../../schema.js';
import { shortened } from '../announcements/create.js';

interface Asked {
  organisationId: string;
  courseId: string;
  lesson: string;
  reviewerAttemptId: string;
}

/**
 * Tells a learner that a trainer gave them a work to review, in the same inbox as every other
 * message, so their choice about alerts on the phone counts here too. It never says whose work.
 */
export async function tellReviewer(
  tx: Transaction,
  { organisationId, courseId, lesson, reviewerAttemptId }: Asked,
): Promise<void> {
  const [reviewer] = await tx
    .select({ userId: enrolments.userId })
    .from(attempts)
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .where(and(eq(attempts.id, reviewerAttemptId), eq(attempts.organisationId, organisationId)));
  const [notice] = await tx
    .insert(notifications)
    .values({
      organisationId,
      courseId,
      title: 'A work to review',
      message: shortened(`Your trainer asks you to review the work of another learner: ${lesson}`),
      // Not one of the messages that admins sent.
      automatic: true,
      audience: 'people',
      audienceName: '1 person',
    })
    .returning({ id: notifications.id });
  await tx
    .insert(notificationPeople)
    .values({ organisationId, notificationId: notice.id, userId: reviewer.userId });
  await sendIfDue(tx, organisationId, notice.id);
}
