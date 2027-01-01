import { sql, type SQL } from 'drizzle-orm';
import { type PeoplePolicy } from '../people/types.js';

/** Whoever asks. Every read and every change goes by it. */
export interface CommunityMe {
  organisationId: string;
  id: string;
  /** Who may manage courses, and so runs the space of every course. */
  courseRule?: PeoplePolicy;
  /** This person may, as far as is known. Every change asks `courseRule` again. */
  runsCourses?: boolean;
}

/** What others see of whoever wrote something. Null: a former member. */
export type CommunityAuthor = { name: string | null } | null;

/**
 * The author of `p`, for `users` under the alias `a`. The name is never an email address, also when
 * somebody has theirs as their name. Somebody who is gone has no name here at all.
 */
export const authorOf: SQL<CommunityAuthor> = sql<CommunityAuthor>`
  case when a.id is not null and a.scim_deleted_at is null then jsonb_build_object('name',
    case when position('@' in a.display_name) = 0 then nullif(btrim(a.display_name), '') end) end`;
export const withAuthor: SQL = sql`left join users a
  on a.id = p.author_id and a.organisation_id = p.organisation_id`;
export const isMine = (me: CommunityMe): SQL<boolean> =>
  sql<boolean>`coalesce(p.author_id = ${me.id}, false)`;
