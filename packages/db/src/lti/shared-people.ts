import { randomUUID } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { nobodyIn } from '../audit-actor.js';
import { recordAudit, type Transaction } from '../audit.js';
import { CompanyLimitError } from '../company-limits.js';
import { addedRecord } from '../courses/enrolment-records.js';
import { enrol } from '../courses/enrolments.js';
import { lockedPeopleCapacity } from '../people/capacity.js';
import { ltiSharedPeople as p, users } from '../schema.js';
import { FROM_OTHER_LMS } from './from-other-lms.js';

interface Shared {
  id: string;
  organisationId: string;
  courseId: string;
}

export interface FromOtherLms {
  issuer: string;
  subject: string;
  name?: string;
  lineItem?: string;
}

/** Their own account here, which no email and no sign-in account leads to. */
async function makePerson(tx: Transaction, shared: Shared, name?: string) {
  const { organisationId, courseId } = shared;
  const room = await lockedPeopleCapacity(tx, organisationId);
  if (room?.remaining === 0) {
    throw new CompanyLimitError('people', room.limit);
  }
  const userId = randomUUID();
  await tx.insert(users).values({
    id: userId,
    organisationId,
    // Nobody can have an address that ends in .invalid, so no mail and no sign-in matches it.
    email: `${userId}@from-other-lms.invalid`,
    displayName: name ?? null,
    status: 'active',
    source: FROM_OTHER_LMS,
    sourceId: userId,
  });
  const system = nobodyIn(organisationId);
  await recordAudit(tx, system, { action: 'person.created', targetId: userId, details: {} });
  const enrolled = await enrol(tx, { organisationId, userId, courseId });
  if (enrolled.status !== 'enrolled') {
    // Undoes the account too: without the course it would open nothing, now or later.
    throw new Error('the course was deleted while somebody came in from another LMS');
  }
  await recordAudit(tx, system, addedRecord(enrolled.enrolment));
  return userId;
}

/** What a later visit mends: a name that was missing the first time. */
async function takeName(tx: Transaction, shared: Shared, userId: string, name?: string) {
  if (name === undefined) {
    return;
  }
  const named = await tx
    .update(users)
    .set({ displayName: name })
    .where(and(eq(users.id, userId), isNull(users.displayName), eq(users.source, FROM_OTHER_LMS)))
    .returning({ id: users.id });
  if (named.length > 0) {
    await recordAudit(tx, nobodyIn(shared.organisationId), {
      action: 'person.updated',
      targetId: userId,
      details: { changed: ['displayName'] },
    });
  }
}

/** Two first visits at once are one person: the second waits and finds what the first made. */
export async function personOf(tx: Transaction, shared: Shared, from: FromOtherLms) {
  const { issuer, subject, name } = from;
  const key = `lti_shared_people:${shared.id}:${issuer}:${subject}`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  const [known] = await tx
    .select({ userId: p.userId, status: users.status })
    .from(p)
    .innerJoin(users, eq(users.id, p.userId))
    .where(and(eq(p.sharedCourseId, shared.id), eq(p.issuer, issuer), eq(p.subject, subject)));
  if (known) {
    if (known.status !== 'deactivated') {
      await takeName(tx, shared, known.userId, name);
    }
    return known;
  }
  const userId = await makePerson(tx, shared, name);
  const { id: sharedCourseId, organisationId } = shared;
  await tx.insert(p).values({ organisationId, sharedCourseId, userId, issuer, subject });
  return { userId, status: 'active' as const };
}
