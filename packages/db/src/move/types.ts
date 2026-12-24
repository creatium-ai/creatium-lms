import { type SQL } from 'drizzle-orm';
import { type PgTable } from 'drizzle-orm/pg-core';

/** A table whose rows go along when one company moves to its own server. */
export interface MovedTable {
  table: PgTable;
  /** The columns that are read, by their names in the database. No other column ever is. */
  moves: readonly string[];
  /** Columns that are never read. The new LMS starts with an empty one. */
  leaves?: readonly string[];
  /** Columns that point at a table further on. They are written once everything else is in. */
  later?: readonly string[];
  /** Which rows are the company's. Left out: those with its id in `organisation_id`. */
  whose?: (organisationId: string) => SQL;
  /** What pages go by. Left out: the primary key. */
  order?: readonly { by: SQL; type: string }[];
  /** How many rows a page has, for a table with large ones. */
  atATime?: number;
}

/** A table that is not read at all, and why. `made again`: the new LMS fills it by itself. */
export interface LeftTable {
  table: PgTable;
  is: 'stays' | 'made again';
  why: string;
}

export const columns = (names: string): readonly string[] => names.trim().split(/\s+/);
