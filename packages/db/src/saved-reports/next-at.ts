import { sql, type SQL } from 'drizzle-orm';

/** The next Monday, or the next first of the month, at midnight in UTC. Always after now. */
export const nextAt = (every: SQL): SQL<Date> =>
  sql<Date>`((date_trunc(${every}, now() at time zone 'UTC')
    + ('1 ' || ${every})::interval) at time zone 'UTC')`;
