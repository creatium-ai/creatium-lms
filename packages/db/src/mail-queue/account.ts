import { sql, type SQL } from 'drizzle-orm';

/**
 * The person `userId` and everybody else who is the same account, as an array of ids: an account is
 * one person in each of its companies. Only for the order and the number of the emails. No company
 * is told of another one. Looked up by key, for the reason `sendable` gives.
 */
export const sameAccount = (userId: SQL): SQL => sql`array(select ${userId}::uuid union all
  select other.id from users other where other.external_id =
    (select me.external_id from users me where me.id = ${userId}::uuid))`;
