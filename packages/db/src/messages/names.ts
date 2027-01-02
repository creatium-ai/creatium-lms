import { sql, type SQL } from 'drizzle-orm';

/**
 * The name other people see, for `users` under the alias `person`. Never an email address, also
 * when somebody has theirs as their name: null then.
 */
export const shownName = (person: SQL): SQL<string | null> => sql<string | null>`
  case when position('@' in ${person}.display_name) = 0
    then nullif(btrim(${person}.display_name), '') end`;

/** The other one of the conversation `m`. Null for anybody who is not in it. */
export const otherIn = (me: string): SQL => sql`case ${me}::uuid
  when m.first_user_id then m.second_user_id when m.second_user_id then m.first_user_id end`;

/** A column of `m` that each of the two has: mine, or that of the other one. */
export const mineIn = (me: string, column: 'read_at' | 'blocked_at'): SQL =>
  sql`case when m.first_user_id = ${me} then m.${sql.raw(`first_${column}`)}
    else m.${sql.raw(`second_${column}`)} end`;

/** The conversation `m` is of this company, and I am one of the two. */
export const withMe = ({ organisationId, id }: Me): SQL =>
  sql`m.organisation_id = ${organisationId} and ${id}::uuid in (m.first_user_id, m.second_user_id)`;

/** Whoever asks. Every read and every change goes by it. */
export interface Me {
  organisationId: string;
  id: string;
}
