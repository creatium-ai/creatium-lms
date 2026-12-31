import { and, eq, inArray, sql, type SQLWrapper } from 'drizzle-orm';
import { auditEvents } from '../schema.js';
import { type Database } from '../sign-in.js';

interface Membership {
  organisationId: string;
  courseId: string;
}

/** Individual membership changes outlive an enrollment row being removed and reused. */
export const membershipEvents = (
  { organisationId, courseId }: Membership,
  person: string | SQLWrapper,
) =>
  and(
    eq(auditEvents.organisationId, organisationId),
    eq(auditEvents.targetType, 'person'),
    eq(auditEvents.targetId, person),
    inArray(auditEvents.action, ['enrolment.added', 'enrolment.removed']),
    sql`lower(${auditEvents.details}->>'courseId') = ${courseId.toLowerCase()}`,
  );

export const removalReviewOf = (id: string | SQLWrapper, count: SQLWrapper) =>
  sql<string>`encode(sha256(convert_to(${id}::text || ':' || coalesce(${count}, 0)::text, 'UTF8')), 'hex')`;

/** Compare after locking the enrolment. Its membership audit is committed with the change. */
export async function matchesRemovalReview(
  db: Database,
  membership: Membership & { id: string; userId: string },
  review: string,
): Promise<boolean> {
  const [current] = await db
    .select({ review: removalReviewOf(membership.id, sql`count(*)`) })
    .from(auditEvents)
    .where(membershipEvents(membership, membership.userId));
  return current?.review === review;
}
