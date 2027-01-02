import { and, asc, eq, inArray, type SQL, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { changeByHand } from '../change-by-hand.js';
import { holdOpenCompany } from '../company-access.js';
import { notDeleted } from '../courses/not-deleted.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import {
  type BACKUP_INTERVALS,
  courseBackupChecks as checks,
  courseBackupSettings as settings,
  courses,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { isDue, NEXT_ROUND } from './due.js';

/** As many courses without a new file as the screen names. */
const NAMED = 5;
const NOT_MADE = ['too_large', 'no_room', 'failed'] as const;

export interface BackupSettings {
  /** Null while it is off. */
  every: (typeof BACKUP_INTERVALS)[number] | null;
  keep: number;
}

export interface CourseNotBackedUp {
  id: string;
  title: string;
  why: (typeof NOT_MADE)[number];
}

export interface BackupStatus {
  settings: (BackupSettings & { nextAt: Date }) | undefined;
  /** How many courses still wait for their turn in this round. */
  waiting: number;
  /** Courses that got no file in this round, and how many there are. */
  notMade: { count: number; first: CourseNotBackedUp[] };
}

const hasNoFile = sql`(${inArray(checks.outcome, [...NOT_MADE])}
  and ${checks.checkedAt} >= ${settings.roundAt})`;
const isOf = (organisationId: string) =>
  and(eq(courses.organisationId, organisationId), notDeleted);
const countOf = (rule: SQL) => sql<number>`count(*) filter (where ${rule})`.mapWith(Number);

async function namesOf(db: Database, organisationId: string): Promise<CourseNotBackedUp[]> {
  const rows = await db
    .select({ id: courses.id, title: courses.title, why: checks.outcome })
    .from(courses)
    .innerJoin(settings, eq(settings.organisationId, courses.organisationId))
    .innerJoin(checks, eq(checks.courseId, courses.id))
    .where(and(isOf(organisationId), hasNoFile))
    .orderBy(asc(courses.title), asc(courses.id))
    .limit(NAMED);
  return rows as CourseNotBackedUp[];
}

export async function courseBackupStatus(
  db: Database,
  organisationId: string,
): Promise<BackupStatus> {
  const { every, keep } = settings;
  const [found] = await db
    .select({ every, keep, nextAt: sql<Date>`${NEXT_ROUND}`.mapWith(settings.roundAt) })
    .from(settings)
    .where(eq(settings.organisationId, organisationId));
  if (!found) {
    return { settings: undefined, waiting: 0, notMade: { count: 0, first: [] } };
  }
  const [{ waiting, count }] = await db
    .select({ waiting: countOf(isDue), count: countOf(hasNoFile) })
    .from(courses)
    .innerJoin(settings, eq(settings.organisationId, courses.organisationId))
    .leftJoin(checks, eq(checks.courseId, courses.id))
    .where(isOf(organisationId));
  const first = count > 0 ? await namesOf(db, organisationId) : [];
  return { settings: found, waiting, notMade: { count, first } };
}

/** False when it was so already. Turning it off keeps the files that are there. */
async function write(
  tx: Transaction,
  organisationId: string,
  { every, keep }: BackupSettings,
): Promise<boolean> {
  const own = eq(settings.organisationId, organisationId);
  if (every === null) {
    return (await tx.delete(settings).where(own).returning()).length > 0;
  }
  const [now] = await tx.select().from(settings).where(own);
  if (now?.every === every && now.keep === keep) {
    return false;
  }
  // The round goes on: another choice alone makes no new file of every course.
  await tx
    .insert(settings)
    .values({ organisationId, every, keep })
    .onConflictDoUpdate({ target: settings.organisationId, set: { every, keep } });
  return true;
}

/** Saving what is there already changes and records nothing. */
export const saveCourseBackups = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  wanted: BackupSettings,
): Promise<'saved' | 'not_allowed'> =>
  changeByHand(db, async (tx) => {
    if (!(await openScene(tx, actor, policy))) {
      return 'not_allowed';
    }
    const { organisationId } = actor;
    // Two admins at once follow one another, and so does a file that is just being kept.
    await holdOpenCompany(tx, organisationId, 'no key update');
    if (await write(tx, organisationId, wanted)) {
      await recordAudit(tx, actor, {
        action: 'course_backups.changed',
        targetId: organisationId,
        details: {
          courseFiles: wanted.every ?? 'off',
          ...(wanted.every && { filesKept: String(wanted.keep) }),
        },
      });
    }
    return 'saved';
  });
