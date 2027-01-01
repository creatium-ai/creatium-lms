import { openOrganisation } from '../../company-access.js';
import { and, eq, gt, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type ContentResult, saveContentResult } from '../content-result.js';
import { enrolmentOfAttempt, holdAccess, stillOpen } from '../access.js';
import { holdAttempt } from '../items/total.js';
import { type LearningEvent, type OnLearned } from '../events.js';
import { itemOfAttempt, playedKind } from '../played.js';
import { type ScormAddress, type ScormFile } from '../scorm/session.js';
import { addXapiStatements, type NewXapiStatement } from './statements.js';

const {
  attempts,
  cmi5Launches,
  cmi5PackageFiles,
  cmi5Packages,
  cmi5Registrations,
  courseItems,
  courses,
  enrolments,
  users,
} = schema;

/** Why a launch's owner may not go on, though the launch itself is a real one. */
export type Cmi5Refusal = 'deactivated' | 'not_enrolled' | 'not_published' | 'access_ended';

/** One launch and what it belongs to, as stored. */
export interface Cmi5LaunchSession {
  launchId: string;
  organisationId: string;
  userId: string;
  attemptId: string;
  registrationId: string;
  packageId: string;
  /** The registration and the grant, in the standards library's terms. */
  record: unknown;
  grant: unknown;
  refusal: Cmi5Refusal | undefined;
}

interface Standing {
  personStatus: string;
  removedAt: Date | null;
  open: boolean;
  published: boolean;
  kind: string | null;
}

// Checked again on every request: a launch does not outlive its owner's right to learn.
function refusalOf(row: Standing): Cmi5Refusal | undefined {
  if (row.personStatus !== 'active') {
    return 'deactivated';
  }
  if (row.removedAt !== null) {
    return 'not_enrolled';
  }
  if (!row.published || row.kind !== 'cmi5') {
    return 'not_published';
  }
  return row.open ? undefined : 'access_ended';
}

/** The attempt a request with this grant will lock. */
export async function findCmi5AttemptId(
  db: Database,
  grantId: string,
): Promise<string | undefined> {
  const [launch] = await db
    .select({ attemptId: cmi5Registrations.attemptId })
    .from(cmi5Launches)
    .innerJoin(cmi5Registrations, eq(cmi5Registrations.id, cmi5Launches.registrationId))
    .where(
      and(eq(cmi5Launches.grantId, grantId), openOrganisation(cmi5Registrations.organisationId)),
    );
  return launch?.attemptId;
}

/** The launch a grant belongs to, or undefined when there is none. */
export async function findCmi5Session(
  db: Database,
  grantId: string,
): Promise<Cmi5LaunchSession | undefined> {
  const [row] = await db
    .select({
      launchId: cmi5Launches.id,
      organisationId: cmi5Registrations.organisationId,
      userId: enrolments.userId,
      attemptId: cmi5Registrations.attemptId,
      registrationId: cmi5Registrations.id,
      packageId: cmi5Registrations.packageId,
      record: cmi5Registrations.record,
      grant: cmi5Launches.grant,
      personStatus: users.status,
      removedAt: enrolments.removedAt,
      open: sql<boolean>`${stillOpen(sql`${enrolments}`)}`,
      published: courses.published,
      kind: playedKind,
    })
    .from(cmi5Launches)
    .innerJoin(cmi5Registrations, eq(cmi5Registrations.id, cmi5Launches.registrationId))
    .innerJoin(attempts, eq(attempts.id, cmi5Registrations.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(courseItems, itemOfAttempt)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        eq(cmi5Launches.grantId, grantId),
        openOrganisation(cmi5Registrations.organisationId),
        // Over once the course was begun again.
        gt(attempts.number, 0),
      ),
    );
  if (!row) {
    return undefined;
  }
  const { personStatus, removedAt, open, published, kind, ...session } = row;
  return { ...session, refusal: refusalOf({ personStatus, removedAt, open, published, kind }) };
}

/** What a request changes. Whatever is left out stays as it is. */
export interface Cmi5Changes {
  record?: unknown;
  grant?: unknown;
  statements?: readonly NewXapiStatement[];
  result?: ContentResult;
}

export type Cmi5Decision<T> = (
  session: Cmi5LaunchSession | undefined,
  tx: Transaction,
) => Promise<{ answer: T; changes?: Cmi5Changes }>;

// Taken before the session is read, and first by a launch too: whoever had the attempt has then
// ended, and the session is read as that left it.
async function holdLaunched(tx: Transaction, grantId: string): Promise<void> {
  const attemptId = sql`(select r.attempt_id from cmi5_registrations r
    join cmi5_launches l on l.registration_id = r.id
    where l.grant_id = ${grantId})`;
  await holdAttempt(tx, attemptId);
  // The session read next then says whether the person may go on, and it stays so.
  await holdAccess(tx, enrolmentOfAttempt(attemptId));
}

async function save(
  tx: Transaction,
  session: Cmi5LaunchSession,
  changes: Cmi5Changes,
): Promise<LearningEvent[]> {
  const { record, grant, statements = [], result } = changes;
  if (record !== undefined) {
    await tx
      .update(cmi5Registrations)
      .set({ record })
      .where(eq(cmi5Registrations.id, session.registrationId));
  }
  if (grant !== undefined) {
    await tx.update(cmi5Launches).set({ grant }).where(eq(cmi5Launches.id, session.launchId));
  }
  await addXapiStatements(tx, session, statements);
  const attempt = result && (await saveContentResult(tx, session.attemptId, result));
  return attempt?.events ?? [];
}

/**
 * Runs one request of a launch's content with its attempt held, so requests of one attempt follow
 * one another: `decide` sees what the one before left, and all it changes lands, or none.
 */
export async function changeCmi5Session<T>(
  db: Database,
  grantId: string,
  decide: Cmi5Decision<T>,
  onLearned?: OnLearned,
): Promise<T> {
  let events: LearningEvent[] = [];
  const given = await db.transaction(async (tx) => {
    await holdLaunched(tx, grantId);
    const session = await findCmi5Session(tx, grantId);
    const { answer, changes } = await decide(session, tx);
    if (session && changes) {
      events = await save(tx, session, changes);
    }
    return answer;
  });
  if (events.length > 0) {
    await onLearned?.(events);
  }
  return given;
}

/**
 * One file of the package a launch plays, for as long as its owner may learn. With a host name for
 * each package it is found on its own only: elsewhere it would run among another's stored data.
 */
export async function findCmi5File(
  db: Database,
  { tokenHash, packageId }: ScormAddress,
  pathKey: string,
): Promise<ScormFile | undefined> {
  const [file] = await db
    .select({
      userId: users.id,
      storageKey: sql<string>`${cmi5Packages.storagePrefix} || ${cmi5PackageFiles.path}`,
      size: cmi5PackageFiles.size,
      contentType: cmi5PackageFiles.contentType,
    })
    .from(cmi5Launches)
    .innerJoin(cmi5Registrations, eq(cmi5Registrations.id, cmi5Launches.registrationId))
    .innerJoin(cmi5Packages, eq(cmi5Packages.id, cmi5Registrations.packageId))
    .innerJoin(
      cmi5PackageFiles,
      and(eq(cmi5PackageFiles.packageId, cmi5Packages.id), eq(cmi5PackageFiles.pathKey, pathKey)),
    )
    .innerJoin(attempts, eq(attempts.id, cmi5Registrations.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(courseItems, itemOfAttempt)
    .innerJoin(users, and(eq(users.id, enrolments.userId), openOrganisation(users.organisationId)))
    .where(
      and(
        eq(cmi5Launches.tokenHash, tokenHash),
        gt(cmi5Launches.expiresAt, sql`now()`),
        packageId === undefined ? undefined : eq(cmi5Packages.id, packageId),
        sql`${enrolments.removedAt} is null and ${courses.published} and ${playedKind} = 'cmi5'`,
        stillOpen(sql`${enrolments}`),
        eq(users.status, 'active'),
      ),
    );
  return file;
}
