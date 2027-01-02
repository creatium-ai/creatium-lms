import { sql } from 'drizzle-orm';
import { type AuditEvent, recordAudit, type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { requireOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type Database } from '../sign-in.js';
import { sameInstant } from './access-end.js';
import { type PersonAndCourse } from './assign-file.js';
import { addedRecord, endRecord } from './enrolment-records.js';
import { notDeletedIn } from './not-deleted.js';
import { rowsOf, timeText } from './raw.js';

/** A course to assign to a person who does not have it by hand yet. */
export interface Assignment extends PersonAndCourse {
  dueAt: Date | null;
  /** The end they are to have: that of the file, or the one they had when it was looked at. */
  endsAt: Date | null;
  /** Whether `endsAt` comes from the file, so that there is something to record. */
  endIsNew: boolean;
}

/**
 * `changed_since`: what the file would do is not what the caller was shown. `busy`: something else
 * held the company's enrolments for too long. After either nothing was written.
 */
export type AssignByFileResult = { status: 'assigned' | 'not_allowed' | 'changed_since' | 'busy' };

/** Looks at the company while nothing can change who has what, and says what to change. */
export type Decide<Changes = readonly Assignment[]> = (
  tx: Transaction,
) => Promise<Changes | 'changed_since'>;

/** What one kind of file changes: what that is, and how it is written. */
export interface ByFile<Changes> {
  decide: Decide<Changes>;
  save: (tx: Transaction, changes: Changes) => Promise<void>;
}

/** One more record for all of it together, beside the usual one of each enrolment. */
export type Summary = (given: readonly Assignment[]) => AuditEvent;

/** What the records say about it. `givenBy` lets a later list take the courses away again. */
interface About {
  givenBy?: 'list';
  summary?: Summary;
}

/** Takes everything back: something changed after the lines were looked at. */
export class ChangedSince extends Error {}

type Written = PersonAndCourse & { endsAt: string | null };
const keyOf = ({ userId, courseId }: PersonAndCourse): string => `${userId} ${courseId}`;

// One statement, so that the emails and the locks are taken once, in one order for every writer.
async function write(tx: Transaction, organisationId: string, given: readonly Assignment[]) {
  const written = await rowsOf<Written>(
    tx,
    sql`insert into enrolments (organisation_id, user_id, course_id, due_at, ends_at)
        select u.organisation_id, u.id, c.id, given."dueAt",
          -- An end that is only kept is never written, so one that was taken away stays away.
          case when given."endIsNew" then given."endsAt" end
        from jsonb_to_recordset(${JSON.stringify(given)}::jsonb)
          as given ("userId" uuid, "courseId" uuid, "dueAt" timestamptz, "endsAt" timestamptz,
            "endIsNew" boolean)
        join users u on u.id = given."userId" and u.organisation_id = ${organisationId}
          and u.status <> 'deactivated'
        join courses c on c.id = given."courseId" and c.organisation_id = ${organisationId}
          and ${notDeletedIn('c')}
        order by u.id, c.id
        for key share of u, c
        on conflict (user_id, course_id) do update
          set removed_at = null, by_hand = true, due_at = excluded.due_at,
            ends_at = case when enrolments.removed_at is null and enrolments.ends_at is not null
              then enrolments.ends_at else excluded.ends_at end
          where enrolments.removed_at is not null or not enrolments.by_hand
        returning user_id::text as "userId", course_id::text as "courseId",
          ${timeText(sql`enrolments.ends_at`)} as "endsAt"`,
  );
  // A person or a course that went away has no row. An end that somebody set meanwhile is kept,
  // and the due date of the file was not held against it.
  const ends = new Map(given.map((one) => [keyOf(one), one.endsAt]));
  const isAsAsked = ({ endsAt, ...one }: Written): boolean =>
    sameInstant(endsAt === null ? null : new Date(endsAt), ends.get(keyOf(one)) ?? null);
  if (written.length !== given.length || !written.every(isAsAsked)) {
    throw new ChangedSince();
  }
}

/** Assigns these courses, each with its record. */
export async function giveCourses(
  tx: Transaction,
  actor: PeopleActor,
  given: readonly Assignment[],
  { givenBy, summary }: About = {},
): Promise<void> {
  if (given.length === 0) {
    return;
  }
  await write(tx, actor.organisationId, given);
  const records = given.flatMap((one) => [
    ...(one.endIsNew ? [endRecord(one, null)] : []),
    addedRecord(one, givenBy),
  ]);
  await recordAudit(tx, actor, [...(summary ? [summary(given)] : []), ...records]);
}

async function changeAll<Changes extends object>(
  tx: Transaction,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { decide, save }: ByFile<Changes>,
): Promise<AssignByFileResult> {
  const { organisationId } = actor;
  if (!(await openScene(tx, actor, policy))) {
    return { status: 'not_allowed' };
  }
  // Two files queue here, and so do the rules and paths that give courses to the same people.
  await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
  // Read, and not held: an upload holds the company after the course, and a lesson that saves its
  // place after the enrollment, so each could wait for the other. A move that closes the company
  // waits for the lock above before anything is copied, so what is saved here is not missed.
  await requireOpenCompany(tx, organisationId);
  const changes = await decide(tx);
  if (changes === 'changed_since') {
    return { status: 'changed_since' };
  }
  await save(tx, changes);
  return { status: 'assigned' };
}

/** Makes every change of a file in one go, or none. */
export async function changeByFile<Changes extends object>(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  file: ByFile<Changes>,
): Promise<AssignByFileResult> {
  try {
    return await changeByHand(db, (tx) => changeAll(tx, actor, policy, file));
  } catch (err) {
    if (err instanceof ChangedSince) {
      return { status: 'changed_since' };
    }
    if (isBusy(err)) {
      return { status: 'busy' };
    }
    throw err;
  }
}

/** Assigns every course of a file or a choice in one go, or none. It changes nothing people have by hand. */
export const assignByFile = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  decide: Decide,
  summary?: Summary,
): Promise<AssignByFileResult> =>
  changeByFile(db, actor, policy, {
    decide,
    save: (tx, given) => giveCourses(tx, actor, given, { summary }),
  });
