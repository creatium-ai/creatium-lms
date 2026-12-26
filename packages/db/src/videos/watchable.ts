import { sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';

// Written once for granting, for every range request and for the captions. A finished attempt may
// watch again: rewatching is allowed, only reports stop counting.
const MAY_LEARN = sql`e.removed_at is null and ${stillOpen()}
  and c.id = e.course_id and c.published
  and u.id = e.user_id and u.organisation_id = e.organisation_id and u.status = 'active'
  and exists (select 1 from organisations o where o.id = e.organisation_id and o.closed_at is null)
  and v.state = 'ready'`;

/** The uploaded file of one item, while it is in the course. */
const fileOfItem = (itemId: SQL): SQL => sql`(select i.video_id from course_items i
  where i.id = ${itemId} and i.course_id = c.id and i.removed_at is null)`;

/** The one file that attempt `a` plays: its item's, or its course's when it is at the course. */
export const FILE_OF_ATTEMPT = sql`(case when a.item_id is null then c.video_id
  else ${fileOfItem(sql`a.item_id`)} end)`;

/** Who may watch video `v` by their attempt. */
export const WATCHABLE_IN_ATTEMPT = sql`${MAY_LEARN} and v.id = ${FILE_OF_ATTEMPT}`;

/** Who may watch video `v` as the whole of course `c`. */
export const WATCHABLE_IN_COURSE = sql`${MAY_LEARN} and v.id = c.video_id`;

/** Who may watch video `v` in an item. A course without modules is one item under its own id. */
export const watchableInItem = (itemId: SQL): SQL => sql`${MAY_LEARN}
  and v.id = (case when c.has_modules then ${fileOfItem(itemId)}
    when c.id = ${itemId} then c.video_id end)`;

/** Who may watch video `v` anywhere in course `c`, for what belongs to the file itself. */
export const WATCHABLE = sql`${MAY_LEARN} and (v.id = c.video_id or exists (
  select 1 from course_items i
  where i.course_id = c.id and i.video_id = v.id and i.removed_at is null))`;
