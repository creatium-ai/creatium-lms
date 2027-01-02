import { and, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { notDeleted } from '../courses/not-deleted.js';
import {
  courses,
  ltiSharedCourses as s,
  ltiSharedPeople as p,
  ltiSharedVisits as v,
  users,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { personOf, type FromOtherLms } from './shared-people.js';

export { type FromOtherLms };

/** How long the other LMS has to answer. */
const ANSWER_MINUTES = 10;
/** How long the course stays open. Coming in again starts anew. */
const OPEN_HOURS = 8;

/** A shared course people can come to now: filled in, published, and its company open. */
export interface OpenSharedCourse {
  id: string;
  organisationId: string;
  courseId: string;
  name: string;
  sendScores: boolean;
  issuer: string;
  clientId: string;
  deploymentId: string;
  authenticationUrl: string;
  jwksUrl: string;
}

/** Undefined for every reason it is closed: whoever asks has not signed in. */
export async function findOpenSharedCourse(
  db: Database,
  id: string,
): Promise<OpenSharedCourse | undefined> {
  const [found] = await db
    .select({ shared: s })
    .from(s)
    .innerJoin(courses, eq(courses.id, s.courseId))
    .where(
      and(
        eq(s.id, id),
        isNull(s.removedAt),
        sql`${s.issuer} is not null`,
        eq(courses.published, true),
        notDeleted,
        openOrganisation(s.organisationId),
      ),
    );
  return found?.shared as OpenSharedCourse | undefined;
}

export interface VisitHashes {
  stateHash: string;
  nonceHash: string;
  browserHash: string;
}

export async function startLtiVisit(
  db: Database,
  { id, organisationId }: OpenSharedCourse,
  hashes: VisitHashes,
): Promise<void> {
  await db.delete(v).where(and(eq(v.sharedCourseId, id), lt(v.expiresAt, sql`now()`)));
  await db.insert(v).values({
    ...hashes,
    organisationId,
    sharedCourseId: id,
    expiresAt: sql`now() + make_interval(mins => ${ANSWER_MINUTES})`,
  });
}

/**
 * Takes the answer to one request to sign in. It is used up before the answer is looked at, so a
 * wrong one cannot be tried again.
 */
export async function spendLtiVisit(
  db: Database,
  sharedCourseId: string,
  { stateHash, browserHash }: Omit<VisitHashes, 'nonceHash'>,
): Promise<{ id: string; nonceHash: string } | undefined> {
  const [visit] = await db
    .update(v)
    .set({ answeredAt: sql`now()` })
    .where(
      and(
        eq(v.sharedCourseId, sharedCourseId),
        eq(v.stateHash, stateHash),
        eq(v.browserHash, browserHash),
        isNull(v.answeredAt),
        gt(v.expiresAt, sql`now()`),
      ),
    )
    .returning({ id: v.id, nonceHash: v.nonceHash });
  return visit;
}

/**
 * Lets the person in: finds or makes their account, and opens the course for a few hours.
 * `gone`: an admin changed or removed the shared course since the request began.
 */
export function openLtiVisit(
  db: Database,
  shared: OpenSharedCourse,
  visitId: string,
  { from, tokenHash }: { from: FromOtherLms; tokenHash: string },
): Promise<'open' | 'deactivated' | 'gone'> {
  return db.transaction(async (tx) => {
    // Held by the row: a change or removal deletes the visit, and waits for this or is seen.
    const [visit] = await tx.select({ id: v.id }).from(v).where(eq(v.id, visitId)).for('update');
    if (!visit) {
      return 'gone';
    }
    const { userId, status } = await personOf(tx, shared, from);
    if (status === 'deactivated') {
      return 'deactivated';
    }
    // Kept also while no scores are sent: an admin may choose them later, for those who came before.
    await tx
      .update(p)
      .set({ lineItem: from.lineItem ?? null })
      .where(eq(p.userId, userId));
    const expiresAt = sql`now() + make_interval(hours => ${OPEN_HOURS})`;
    await tx.update(v).set({ userId, tokenHash, expiresAt }).where(eq(v.id, visitId));
    return 'open';
  });
}

export interface LtiVisitor {
  id: string;
  organisationId: string;
  email: string;
  displayName: string | null;
  onlyCourse: string;
}

/** Asked on every request, so an account that is turned off or a course that is removed ends it. */
export async function findLtiVisitor(
  db: Database,
  tokenHash: string,
): Promise<LtiVisitor | undefined> {
  const [found] = await db
    .select({
      id: users.id,
      organisationId: users.organisationId,
      email: users.email,
      displayName: users.displayName,
      onlyCourse: s.courseId,
    })
    .from(v)
    .innerJoin(s, and(eq(s.id, v.sharedCourseId), isNull(s.removedAt)))
    .innerJoin(users, and(eq(users.id, v.userId), eq(users.organisationId, v.organisationId)))
    .where(
      and(eq(v.tokenHash, tokenHash), gt(v.expiresAt, sql`now()`), ne(users.status, 'deactivated')),
    );
  return found;
}
