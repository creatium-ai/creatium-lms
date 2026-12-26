import { sql } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';

/**
 * Who may watch, written once for granting, for every range request and for the captions. A finished
 * attempt may watch again: rewatching is allowed, only reports stop counting.
 */
export const WATCHABLE = sql`e.removed_at is null and ${stillOpen()}
  and c.id = e.course_id and c.published and c.kind = 'video'
  and u.id = e.user_id and u.organisation_id = e.organisation_id and u.status = 'active'
  and exists (select 1 from organisations o where o.id = e.organisation_id and o.closed_at is null)
  and v.id = c.video_id and v.state = 'ready'`;
