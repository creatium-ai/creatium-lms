import { openOrganisation } from '../../company-access.js';
import { and, eq, gt, ne, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { enrolmentOfAttempt, holdAccess, stillOpen } from '../access.js';
import { holdAttempt } from '../items/total.js';
import { itemOfAttempt, playedKind } from '../played.js';
import { refusalOf, type ScormRefusal } from './refusal.js';
import { type ScormVersionName } from './packages.js';

export type { ScormRefusal } from './refusal.js';

const {
  attempts,
  courseItems,
  courses,
  enrolments,
  scormAttempts,
  scormLaunches,
  scormPackageFiles,
  scormPackages,
  users,
} = schema;

/** One session of SCORM content, as stored. */
export interface ScormSession {
  attemptId: string;
  launchId: string;
  packageId: string;
  scormVersion: ScormVersionName;
  settings: Record<string, unknown>;
  launchHref: string;
  mayRecord: boolean;
  learner: { id: string; name: string };
  /** Whether the attempt was ever completed, in this round or before. */
  completed: boolean;
  /** The result kept so far. */
  kept: Pick<typeof scormAttempts.$inferSelect, 'success' | 'scoreRaw' | 'scoreScaled'>;
  base: unknown;
  live: unknown;
  /** Which opening of the launch's page this is. */
  page: number;
  applied: number;
  finished: boolean;
  secondsBefore: number;
  /** Time of this session, as of its last commit, that its content did not report. */
  unreportedSeconds: number;
  /** Since the session opened, by the database's clock. */
  elapsedSeconds: number;
}

/** What the address of a launch says: its secret, and the package when that has a host of its own. */
export interface ScormAddress {
  tokenHash: string;
  packageId?: string;
}

export type ScormSessionResult =
  { status: 'open'; session: ScormSession } | { status: ScormRefusal };

const columns = {
  attemptId: attempts.id,
  launchId: scormLaunches.id,
  currentLaunchId: scormAttempts.launchId,
  packageId: scormPackages.id,
  scormVersion: scormPackages.scormVersion,
  settings: scormPackages.settings,
  launchHref: scormPackages.launchHref,
  mayRecord: scormPackages.mayRecord,
  learnerId: users.id,
  displayName: users.displayName,
  completed: sql<boolean>`${attempts.completedAt} is not null`,
  kept: {
    success: scormAttempts.success,
    scoreRaw: scormAttempts.scoreRaw,
    scoreScaled: scormAttempts.scoreScaled,
  },
  base: scormAttempts.base,
  live: scormAttempts.live,
  page: scormAttempts.page,
  applied: scormAttempts.applied,
  finished: scormAttempts.finished,
  secondsBefore: scormAttempts.secondsBefore,
  unreportedSeconds: scormAttempts.unreportedSeconds,
  elapsedSeconds: sql<number>`extract(epoch from now() - ${scormAttempts.openedAt})::float8`,
  removedAt: enrolments.removedAt,
  open: sql<boolean>`${stillOpen(sql`${enrolments}`)}`,
  published: courses.published,
  kind: playedKind,
  personStatus: users.status,
};

const isAt = ({ tokenHash, packageId }: ScormAddress) =>
  and(
    eq(scormLaunches.tokenHash, tokenHash),
    gt(scormLaunches.expiresAt, sql`now()`),
    packageId === undefined ? undefined : eq(scormLaunches.packageId, packageId),
  );

/** The attempt a launch will lock, without reading the data it has saved. */
export async function findScormAttemptId(
  db: Database,
  address: ScormAddress,
): Promise<string | undefined> {
  const [launch] = await db
    .select({ attemptId: scormLaunches.attemptId })
    .from(scormLaunches)
    .innerJoin(attempts, eq(attempts.id, scormLaunches.attemptId))
    .where(and(isAt(address), openOrganisation(attempts.organisationId)));
  return launch?.attemptId;
}

const sessionQuery = (db: Database, address: ScormAddress) =>
  db
    .select(columns)
    .from(scormLaunches)
    .innerJoin(scormAttempts, eq(scormAttempts.attemptId, scormLaunches.attemptId))
    .innerJoin(attempts, eq(attempts.id, scormAttempts.attemptId))
    .innerJoin(scormPackages, eq(scormPackages.id, scormLaunches.packageId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(courseItems, itemOfAttempt)
    .innerJoin(users, and(eq(users.id, enrolments.userId), openOrganisation(users.organisationId)))
    // A content package has no session: nothing its pages send may count as a result.
    .where(and(isAt(address), ne(scormPackages.scormVersion, 'ims')));

/**
 * Holds the attempt a token is for. Taken before the session is read: a launch or a commit that
 * had it has then ended, and the session is read as that left it.
 */
export async function holdLaunched(tx: Transaction, tokenHash: string): Promise<void> {
  const attemptId = sql`(select attempt_id from scorm_launches where token_hash = ${tokenHash})`;
  await holdAttempt(tx, attemptId);
  // The session read next then says whether the person may go on, and it stays so.
  await holdAccess(tx, enrolmentOfAttempt(attemptId));
}

/** The session a launch's address opens. */
export async function findScormSession(
  db: Database,
  address: ScormAddress,
): Promise<ScormSessionResult> {
  const [row] = await sessionQuery(db, address);
  if (!row) {
    return { status: 'no_session' };
  }
  const refusal = refusalOf(row);
  if (refusal) {
    return { status: refusal };
  }
  const {
    learnerId,
    displayName,
    currentLaunchId: _launch,
    removedAt: _removed,
    open: _open,
    published: _published,
    kind: _kind,
    personStatus: _status,
    ...rest
  } = row;
  return {
    status: 'open',
    session: {
      ...rest,
      learner: { id: learnerId, name: displayName ?? '' },
      elapsedSeconds: Math.max(0, Number(rest.elapsedSeconds)),
    },
  };
}

export interface ScormFile {
  userId: string;
  storageKey: string;
  size: number;
  contentType: string;
  /** The lesson is done once this is opened: of a content package that nobody saw yet. */
  completes?: boolean;
}

/** One file of the package a launch plays, for as long as its owner may learn. */
export async function findScormFile(
  db: Database,
  address: ScormAddress,
  pathKey: string,
): Promise<ScormFile | undefined> {
  const [file] = await db
    .select({
      userId: users.id,
      storageKey: sql<string>`${scormPackages.storagePrefix} || ${scormPackageFiles.path}`,
      size: scormPackageFiles.size,
      contentType: scormPackageFiles.contentType,
      completes: sql<boolean>`(${scormPackages.scormVersion} = 'ims'
        and ${attempts.completedAt} is null and ${attempts.pastItemId} is null)`,
    })
    .from(scormLaunches)
    .innerJoin(scormPackages, eq(scormPackages.id, scormLaunches.packageId))
    .innerJoin(
      scormPackageFiles,
      and(
        eq(scormPackageFiles.packageId, scormPackages.id),
        eq(scormPackageFiles.pathKey, pathKey),
      ),
    )
    .innerJoin(attempts, eq(attempts.id, scormLaunches.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .leftJoin(courseItems, itemOfAttempt)
    .innerJoin(users, and(eq(users.id, enrolments.userId), openOrganisation(users.organisationId)))
    .where(
      and(
        isAt(address),
        sql`${enrolments.removedAt} is null and ${courses.published} and ${playedKind} = 'scorm'`,
        stillOpen(sql`${enrolments}`),
        eq(users.status, 'active'),
      ),
    );
  return file;
}
