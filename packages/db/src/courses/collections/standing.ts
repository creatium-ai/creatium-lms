import { sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { type Database } from '../../sign-in.js';
import { holdAccess, stillOpen } from '../access.js';
import { isOpen } from '../items/opening.js';
import { isShown } from '../items/shown.js';
import { holdAttempt } from '../items/total.js';
import { type GroupsOfLesson } from '../groups/together.js';
import { type AttemptOwner, type AttemptRefusal } from '../progress.js';
import { rowsOf } from '../raw.js';
import { type CollectionForm, formOf } from './rows.js';

/** Why the caller gets nothing of a collection. */
export type CollectionRefusal =
  | Exclude<AttemptRefusal, 'superseded' | 'changed' | 'wrong_rule'>
  | 'opens_after'
  | 'not_collection';

interface Standing extends GroupsOfLesson {
  enrolmentId: string;
  courseId: string;
  itemId: string;
  removed: boolean;
  published: boolean;
  open: boolean;
  there: boolean;
  /** Its date has come. */
  due: boolean;
  done: boolean;
  /** A renewal set it aside: to read, and not to add to. */
  past: boolean;
  written: string | null;
}

export interface OpenCollection extends Pick<
  Standing,
  'enrolmentId' | 'courseId' | 'itemId' | 'past' | 'groupMode' | 'groupSetId'
> {
  form: CollectionForm;
}

/** The caller's own attempt at an item. Anyone else's is as if it did not exist. */
async function standingOf(db: Database, owner: AttemptOwner): Promise<Standing | undefined> {
  const [found] = await rowsOf<Standing>(
    db,
    sql`select e.id::text as "enrolmentId", e.course_id::text as "courseId",
               i.id::text as "itemId", e.removed_at is not null as "removed",
               c.published and c.deleted_at is null as "published", ${stillOpen()} as "open",
               ${isShown()} as "there", ${isOpen()} as "due",
               a.completed_at is not null as "done", i.collection as "written",
               i.group_mode as "groupMode", i.group_set_id::text as "groupSetId",
               a.past_item_id is not null as "past"
        from attempts a
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join course_items i on i.id = coalesce(a.item_id, a.past_item_id)
        where a.id = ${owner.attemptId} and a.organisation_id = ${owner.organisationId}
          and e.user_id = ${owner.userId}`,
  );
  return found;
}

function refusalOf(found: Standing, writes: boolean): CollectionRefusal | undefined {
  const order: [boolean, CollectionRefusal][] = [
    [found.removed, 'not_enrolled'],
    [!found.published, 'not_published'],
    [!found.open, 'access_ended'],
    [!found.there, 'item_not_found'],
    // What is finished or set aside stays to read when its author moves the date.
    [!found.due && (writes || !(found.done || found.past)), 'opens_after'],
  ];
  return order.find(([refused]) => refused)?.[1];
}

/** The collection an attempt of the caller is at, or why it is closed to them. */
export async function openCollection(
  db: Database,
  owner: AttemptOwner,
  writes = false,
): Promise<OpenCollection | CollectionRefusal> {
  const found = await standingOf(db, owner);
  if (!found) {
    return 'not_found';
  }
  const { written, ...standing } = found;
  return (
    refusalOf(found, writes) ??
    (written === null ? 'not_collection' : { ...standing, form: formOf(written) })
  );
}

/**
 * The same for a write: the attempt and then the enrolment are held, the order of every writer, so
 * an approval, a second press and the end of someone's access come wholly before this or after it.
 */
export async function holdCollection(
  tx: Transaction,
  owner: AttemptOwner,
): Promise<OpenCollection | CollectionRefusal> {
  const early = await standingOf(tx, owner);
  if (!early) {
    return 'not_found';
  }
  await holdAttempt(tx, sql`${owner.attemptId}::uuid`);
  await holdAccess(tx, sql`${early.enrolmentId}::uuid`);
  return openCollection(tx, owner, true);
}
