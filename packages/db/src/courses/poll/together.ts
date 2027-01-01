import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { type CourseItemRow } from '../modules/values.js';
import { SHOWN_TOGETHER } from '../survey/mine.js';

export type PollPlace = Pick<CourseItemRow, 'id' | 'organisationId'>;

/** The answers to a poll, one for each person: what they picked, and what is counted of it. */
export const answersTo = ({ id, organisationId }: PollPlace): SQL => sql`
  select p.attempt_id, p.option_ids, p.counted_option_ids
  from poll_answers p join attempts a on a.id = p.attempt_id
  where a.item_id = ${id} and p.organisation_id = ${organisationId}`;

/**
 * Counts new and changed answers once enough people gave one since the last time, all at once as the
 * survey after a course does. For a poll without names, whose row the caller holds.
 */
export async function countTogether(tx: Transaction, place: PollPlace): Promise<void> {
  await tx.execute(sql`with waiting as (
      select given.attempt_id from (${answersTo(place)}) as given
      where given.counted_option_ids is distinct from given.option_ids)
    update poll_answers set counted_option_ids = option_ids
    where attempt_id in (select attempt_id from waiting)
      and (select count(*) from waiting) >= ${SHOWN_TOGETHER}`);
}
