import { sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { KEEP_SETTLED } from '../keep-events.js';
import { formOf } from './rows.js';

interface Written {
  id: string;
  collection?: string | null;
}

/** Everyone's attempts at the lesson, in the order of every writer, so an entry waits or is seen. */
const holdAttempts = (tx: Transaction, itemId: string) =>
  tx.execute(sql`select count(*) from (
    select 1 from attempts a
    where a.enrolment_id in (select b.enrolment_id from attempts b
        where b.item_id = ${itemId} or b.past_item_id = ${itemId})
      and (a.item_id is null or a.item_id = ${itemId})
    order by a.enrolment_id, a.number
    for no key update of a) held`);

/** Nobody approves here any more, so what waits is let in, also from before a renewal. */
const letIn = (tx: Transaction, itemId: string) =>
  tx.execute(sql`update collection_entries c set approved_at = now()
    from attempts a
    where a.id = c.attempt_id and c.approved_at is null
      and (a.item_id = ${itemId} or a.past_item_id = ${itemId})`);

/**
 * As `settleAttempt`, for everyone at once: only up, and nobody who is done is touched. Who is done
 * by this has the lesson in the learning log.
 */
const settleAll = (tx: Transaction, itemId: string, needed: number) =>
  tx.execute(sql`with settled as (update attempts set
      progress = greatest(attempts.progress, least(1, n.counted::float8 / ${needed}::int)),
      completed_at = case when n.counted >= ${needed}::int then now() end
    from (select c.attempt_id, count(*) as counted
      from collection_entries c join attempts a on a.id = c.attempt_id
      where a.item_id = ${itemId} and c.approved_at is not null
      group by c.attempt_id) n
    where attempts.id = n.attempt_id and attempts.completed_at is null
    returning attempts.enrolment_id, attempts.item_id, attempts.completed_at)
    ${KEEP_SETTLED}`);

/**
 * After an author changed the form of a collection: whoever has enough entries by the new one has
 * done the lesson. The caller holds the course, and works the course out from its lessons next.
 */
export async function settleNewForms(
  tx: Transaction,
  changed: readonly Written[],
  before: ReadonlyMap<string, Written>,
): Promise<void> {
  for (const { id, collection } of changed) {
    const was = before.get(id)?.collection;
    if (!collection || !was || was === collection) {
      continue;
    }
    const { approval, entriesNeeded } = formOf(collection);
    await holdAttempts(tx, id);
    if (!approval) {
      await letIn(tx, id);
    }
    await settleAll(tx, id, entriesNeeded);
  }
}
