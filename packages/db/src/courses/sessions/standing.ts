import { sql } from 'drizzle-orm';
import { type Database } from '../../sign-in.js';
import { stillOpen } from '../access.js';
import { isOpen } from '../items/opening.js';
import { isShown } from '../items/shown.js';
import { type AttemptOwner, type AttemptRefusal } from '../progress.js';
import { rowsOf } from '../raw.js';

export type Refusal =
  Exclude<AttemptRefusal, 'superseded' | 'changed' | 'wrong_rule'> | 'opens_after' | 'not_session';

/** What decides whether the caller may see and choose the dates of the lesson they opened. */
export interface Standing {
  organisationId: string;
  enrolmentId: string;
  itemId: string;
  courseId: string;
  title: string;
  removed: boolean;
  published: boolean;
  open: boolean;
  there: boolean;
  /** Its date has come. */
  due: boolean;
  isSession: boolean;
  done: boolean;
}

/** The caller's own attempt at an item. Anyone else's is as if it did not exist. */
export async function standingOf(db: Database, owner: AttemptOwner): Promise<Standing | undefined> {
  const [found] = await rowsOf<Standing>(
    db,
    sql`select e.organisation_id::text as "organisationId", e.id::text as "enrolmentId",
               i.id::text as "itemId", c.id::text as "courseId", i.title as "title",
               e.removed_at is not null as "removed",
               c.published and c.deleted_at is null as "published", ${stillOpen()} as "open",
               ${isShown()} as "there", ${isOpen()} as "due", i.kind = 'session' as "isSession",
               a.completed_at is not null as "done"
        from attempts a
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join course_items i on i.id = a.item_id
        where a.id = ${owner.attemptId} and a.organisation_id = ${owner.organisationId}
          and e.user_id = ${owner.userId}`,
  );
  return found;
}

export function refusalOf(found: Standing | undefined): Refusal | undefined {
  if (!found) {
    return 'not_found';
  }
  const order: [boolean, Refusal][] = [
    [found.removed, 'not_enrolled'],
    [!found.published, 'not_published'],
    [!found.open, 'access_ended'],
    [!found.there, 'item_not_found'],
    // What is finished stays to read when its author moves the date.
    [!found.due && !found.done, 'opens_after'],
    [!found.isSession, 'not_session'],
  ];
  return order.find(([refused]) => refused)?.[1];
}
