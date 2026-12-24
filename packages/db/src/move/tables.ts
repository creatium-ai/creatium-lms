import { getTableName, sql, type SQL } from 'drizzle-orm';
import { COURSE_TABLES } from './course-tables.js';
import { PEOPLE_TABLES } from './people-tables.js';
import { PROGRESS_TABLES } from './progress-tables.js';
import { type MovedTable } from './types.js';

/**
 * Every table that goes along when one company moves to its own server, each after the tables its
 * rows point at. Only videos and courses point at each other: whoever writes them fills in
 * `videos.course_id` once the courses are there. A new table or column is added here or to
 * `LEFT_TABLES`: a test fails until it is.
 */
export const MOVED_TABLES = [...PEOPLE_TABLES, ...COURSE_TABLES, ...PROGRESS_TABLES];

/** The names of the tables to read, in the order they can be written in. */
export const movedTableNames = (): string[] => MOVED_TABLES.map(({ table }) => getTableName(table));

export function movedTable(name: string): MovedTable {
  const found = MOVED_TABLES.find(({ table }) => getTableName(table) === name);
  if (!found) {
    throw new Error(`${name} is not a table that moves`);
  }
  return found;
}

/** Which rows of a table are the company's. */
export const rowsOfCompany = ({ whose }: MovedTable, organisationId: string): SQL =>
  whose?.(organisationId) ?? sql`organisation_id = ${organisationId}`;
