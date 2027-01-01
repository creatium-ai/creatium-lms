import { sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { isForThem } from '../courses/items/for-people.js';
import { markedLesson } from '../courses/items/marked.js';
import { isOpen } from '../courses/items/opening.js';
import { isRequired, isShown } from '../courses/items/shown.js';

// Written once for granting, for every range request and for the captions. A finished attempt may
// watch again: rewatching is allowed, only reports stop counting.
const MAY_LEARN = sql`e.removed_at is null and ${stillOpen()}
  and c.id = e.course_id and c.published
  and u.id = e.user_id and u.organisation_id = e.organisation_id and u.status = 'active'
  and exists (select 1 from organisations o where o.id = e.organisation_id and o.closed_at is null)
  and v.state = 'ready'`;

/**
 * Whether lesson `i` of course `c` still waits for another: the rule of `opensAfterIn`, held to the
 * same table of cases. What was started stays open; else no required lesson before it may be left to do.
 * It knows no package rules, which can lift this order: use `opensLater` to ask about one lesson.
 */
const WAITS = sql`(c.in_order
  and not exists (select 1 from attempts mine where mine.enrolment_id = e.id and mine.item_id = i.id)
  and exists (select 1 from course_items b
    join course_modules bm on bm.id = b.module_id
    join course_modules im on im.id = i.module_id
    where b.course_id = c.id and ${isRequired(sql`b`)} and ${isForThem(sql`b`, sql`e`)}
      and (bm.position, b.position) < (im.position, i.position)
      and not exists (select 1 from attempts done where done.enrolment_id = e.id
        and done.item_id = b.id and done.completed_at is not null)
      and not ${markedLesson(sql`e.id`, sql`b.id`)}))`;

/**
 * The one file that attempt `a` plays: its item's while that is in the course, or its course's when
 * it is at the course. What was started stays open to the order, so only its date is
 * asked for.
 */
export const FILE_OF_ATTEMPT = sql`(case when a.item_id is null then c.video_id
  else (select i.video_id from course_items i
    where i.id = a.item_id and i.course_id = c.id and ${isShown()} and ${isOpen()}) end)`;

/** Who may watch video `v` by their attempt. */
export const WATCHABLE_IN_ATTEMPT = sql`${MAY_LEARN} and v.id = ${FILE_OF_ATTEMPT}`;

/** Who may watch video `v` as the whole of course `c`. */
export const WATCHABLE_IN_COURSE = sql`${MAY_LEARN} and v.id = c.video_id`;

/**
 * Who may watch video `v` in an item, once that is open to them: the caller asks `opensLater`. A
 * course without modules is one item under its own id.
 */
export const watchableInItem = (itemId: SQL): SQL => sql`${MAY_LEARN}
  and v.id = (case when c.has_modules then (select i.video_id from course_items i
      where i.id = ${itemId} and i.course_id = c.id and ${isShown()} and ${isOpen()})
    when c.id = ${itemId} then c.video_id end)`;

/** A null item is open. Package rules can lift a wait, so check those items with opensLater. */
export const WATCHABLE = sql`select c.id as "courseId",
    case when c.video_id is distinct from v.id and ${WAITS} then i.id end as "itemId"
  from courses c
  left join course_items i on i.course_id = c.id and i.video_id = v.id
    and ${isShown()} and ${isOpen()}
  where ${MAY_LEARN} and (v.id = c.video_id or i.id is not null)`;
