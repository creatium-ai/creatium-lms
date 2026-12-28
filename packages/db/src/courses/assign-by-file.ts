import { sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { changeByHand, isBusy } from '../change-by-hand.js';
import { holdOpenCompany } from '../company-access.js';
import { openScene } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type Database } from '../sign-in.js';
import { type PersonAndCourse } from './assign-file.js';
import { addedRecord, endRecord } from './enrolment-records.js';
import { notDeletedIn } from './not-deleted.js';
import { rowsOf } from './raw.js';

/** A course to assign to a person who does not have it by hand yet. */
export interface Assignment extends PersonAndCourse {
  dueAt: Date | null;
  /** Null leaves the end they have, if they have one. */
  endsAt: Date | null;
}

/**
 * `changed_since`: what the file would do is not what the caller was shown. `busy`: something else
 * held the company's enrolments for too long. After either nothing was written.
 */
export type AssignByFileResult = { status: 'assigned' | 'not_allowed' | 'changed_since' | 'busy' };

/** Looks at the company while nothing can change who has what, and says what to assign. */
export type Decide = (tx: Transaction) => Promise<readonly Assignment[] | 'changed_since'>;

/** Takes everything back: a person or a course went away after the lines were looked at. */
class WentAway extends Error {}

// One statement, so that the emails and the locks are taken once, in one order for every writer.
async function write(tx: Transaction, organisationId: string, given: readonly Assignment[]) {
  const written = await rowsOf<PersonAndCourse>(
    tx,
    sql`insert into enrolments (organisation_id, user_id, course_id, due_at, ends_at)
        select u.organisation_id, u.id, c.id, given."dueAt", given."endsAt"
        from jsonb_to_recordset(${JSON.stringify(given)}::jsonb)
          as given ("userId" uuid, "courseId" uuid, "dueAt" timestamptz, "endsAt" timestamptz)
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
        returning user_id::text as "userId", course_id::text as "courseId"`,
  );
  if (written.length !== given.length) {
    throw new WentAway();
  }
}

async function assignAll(
  tx: Transaction,
  actor: PeopleActor,
  policy: PeoplePolicy,
  decide: Decide,
): Promise<AssignByFileResult> {
  const { organisationId } = actor;
  if (!(await openScene(tx, actor, policy))) {
    return { status: 'not_allowed' };
  }
  await holdOpenCompany(tx, organisationId, 'share');
  // Two files queue here, and so do the rules and paths that give courses to the same people.
  await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
  const given = await decide(tx);
  if (given === 'changed_since') {
    return { status: given };
  }
  if (given.length > 0) {
    await write(tx, organisationId, given);
    const records = given.flatMap((one) => [
      ...(one.endsAt ? [endRecord(one, null)] : []),
      addedRecord(one),
    ]);
    await recordAudit(tx, actor, records);
  }
  return { status: 'assigned' };
}

/** Assigns every course of a file in one go, or none. It changes nothing people have by hand. */
export async function assignByFile(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  decide: Decide,
): Promise<AssignByFileResult> {
  try {
    return await changeByHand(db, (tx) => assignAll(tx, actor, policy, decide));
  } catch (err) {
    if (err instanceof WentAway) {
      return { status: 'changed_since' };
    }
    if (isBusy(err)) {
      return { status: 'busy' };
    }
    throw err;
  }
}
