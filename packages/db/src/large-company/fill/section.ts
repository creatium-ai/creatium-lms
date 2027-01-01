import { sql, type SQL } from 'drizzle-orm';
import { type Company } from '../size.js';

export interface Made {
  company: Company;
  /** The id of the company, as SQL. */
  org: SQL;
  /** The day every date is counted back from, as SQL. */
  today: SQL;
}

/** One statement of the fill: everything of one kind for one company. */
export interface Section {
  name: string;
  write: (made: Made) => SQL;
}

export const madeFor = (company: Company, organisationId: string, today: Date): Made => ({
  company,
  org: sql`${organisationId}::uuid`,
  today: sql`${today.toISOString()}::timestamptz`,
});
