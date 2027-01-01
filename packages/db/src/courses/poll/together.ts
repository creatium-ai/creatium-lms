import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { type CourseItemRow } from '../modules/values.js';
import { SHOWN_TOGETHER } from '../survey/mine.js';

export type PollPlace = Pick<CourseItemRow, 'id' | 'organisationId'>;

// A renewal sets the attempts before it aside, and their answers with them.
const isOf = (id: string): SQL => sql`(a.item_id = ${id} or a.past_item_id = ${id})`;

/**
 * The newest answer of each person to a poll: what they picked, and what is counted of it. The one
 * from before a renewal stands until they answer again. Taken out at once, it would be told.
 */
export const answersTo = ({ id, organisationId }: PollPlace): SQL => sql`
  select distinct on (a.enrolment_id) p.attempt_id, p.option_ids, p.counted_option_ids
  from poll_answers p join attempts a on a.id = p.attempt_id
  where ${isOf(id)} and p.organisation_id = ${organisationId}
  order by a.enrolment_id, a.number desc`;

/** What was counted of this person before the renewal they now answer in. It is, until the next count. */
export const countedBefore = ({ id }: PollPlace, attemptId: string): SQL => sql`(
  select p.counted_option_ids from poll_answers p join attempts a on a.id = p.attempt_id
  where ${isOf(id)} and a.number < 0
    and a.enrolment_id = (select now.enrolment_id from attempts now where now.id = ${attemptId})
  order by a.number desc limit 1)`;

/**
 * Counts new answers once enough people gave their first one since the last time, all at once as the
 * survey after a course does. Changed ones are counted with them and never bring a count about:
 * whoever changed theirs knows both answers, and could work out the one new answer beside it. For a
 * poll without names, whose row the caller holds.
 */
export async function countTogether(tx: Transaction, place: PollPlace): Promise<void> {
  await tx.execute(sql`with waiting as (
      select given.attempt_id, given.counted_option_ids is null as is_first
      from (${answersTo(place)}) as given
      where given.counted_option_ids is distinct from given.option_ids)
    update poll_answers set counted_option_ids = option_ids
    where attempt_id in (select attempt_id from waiting)
      and (select count(*) from waiting where is_first) >= ${SHOWN_TOGETHER}`);
}
