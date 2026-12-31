import { sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import type { Database } from '../sign-in.js';
import type { NotificationAudience } from './groups.js';
import { active, enrolled, member } from './send.js';

export interface NotificationReach {
  published: boolean;
  recipients: number;
  /** Of these, the ones who are not on the linked course and get no link to it. */
  notOnCourse: number;
}

function belongs(audience: NotificationAudience): SQL {
  switch (audience.kind) {
    case 'everyone':
      return sql`true`;
    case 'people':
      return sql`u.id in ${audience.ids}`;
    case 'group':
      return sql`exists (select 1 from notification_group_members g
        where g.organisation_id=u.organisation_id and g.group_id=${audience.id} and g.user_id=u.id)`;
    case 'team':
      return member;
    case 'course':
      return enrolled;
  }
}

/** A group, team or course of this company, or none of it is answered. */
function known(audience: NotificationAudience, org: string): SQL {
  switch (audience.kind) {
    case 'everyone':
    case 'people':
      return sql`true`;
    case 'group':
      return sql`exists (select 1 from notification_groups g
        where g.organisation_id=${org} and g.id=${audience.id})`;
    case 'team':
      return sql`exists (select 1 from org_units t
        where t.organisation_id=${org} and t.id=${audience.id} and t.kind='team')`;
    case 'course':
      return sql`exists (select 1 from courses dc
        where dc.organisation_id=${org} and dc.id=${audience.id} and ${notDeletedIn('dc')})`;
  }
}

const idOf = (audience: NotificationAudience, kind: 'team' | 'course') =>
  audience.kind === kind ? audience.id : null;

/**
 * Who a message would go to now, and how many of them could not open its course. Nothing when the
 * course or the audience is not there.
 */
export async function notificationReach(
  db: Database,
  organisationId: string,
  { audience, courseId }: { audience: NotificationAudience; courseId: string },
): Promise<NotificationReach | undefined> {
  const [reach] = await rowsOf<NotificationReach>(
    db,
    sql`
    select c.published,counts.recipients,counts."notOnCourse" from courses c
    cross join lateral (
      select count(*)::int as recipients,count(*) filter (where not exists (
        select 1 from enrolments e where e.organisation_id=u.organisation_id and e.user_id=u.id
          and e.course_id=c.id and e.removed_at is null and ${stillOpen()}
      ))::int as "notOnCourse"
      from users u cross join (select ${organisationId}::uuid as organisation_id,
        ${idOf(audience, 'team')}::uuid as team_id,
        ${idOf(audience, 'course')}::uuid as audience_course_id) n
      where u.organisation_id=n.organisation_id and ${active} and ${belongs(audience)}
    ) counts
    where c.organisation_id=${organisationId} and c.id=${courseId} and ${notDeletedIn('c')}
      and ${known(audience, organisationId)}`,
  );
  return reach;
}
