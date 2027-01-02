import { type SQL } from 'drizzle-orm';
import { type AnyPgColumn, type PgTable } from 'drizzle-orm/pg-core';

/** One person of one company. An account in two companies is two of these. */
export interface PersonKey {
  organisationId: string;
  userId: string;
  /** The file is for the person themself, not for somebody who may change them. */
  isOneself?: boolean;
}

/** The files the rows go into, by name. */
export const PERSON_FILES = ['person', 'learning', 'lesson-data', 'services', 'log'] as const;
export type PersonFile = (typeof PERSON_FILES)[number];

export type PersonRow = Record<string, unknown>;

/** A table whose rows about a person go into the file of their data. */
export interface GivenTable {
  table: PgTable;
  /** Oldest first, with the key to break ties. Use just the key for untimed survey outcomes. */
  time: AnyPgColumn<{ data: Date }> | null;
  file: PersonFile;
  /** What its rows are called in that file. */
  as: string;
  /** What it says about the person. */
  why: string;
  /** The columns that are read, by their names in the database. No other column ever is. */
  gives: readonly string[];
  /** Only in the personal download. */
  ownOnly?: readonly string[];
  /** Columns that are never read: ids of others, secrets, and what says nothing on its own. */
  leaves: readonly string[];
  /** How a column is read in place of as it is, or one more value that is looked up. */
  reads?: Readonly<Record<string, SQL>>;
  whose: (person: PersonKey) => SQL;
  /** Takes out of a row what is not the person's. `email` is their own address. */
  clean?: (row: PersonRow, email: string) => PersonRow;
  /** Words nobody else may read, so an admin who asks for the file gets it without them. */
  onlyForOneself?: true;
  /** Its rows can be large, so only this many are read at once. */
  large?: number;
}

/** Why a table is not in the file. The file says each of these in plain words. */
export const KEPT_BACK = ['sign_in', 'short_lived', 'services', 'company'] as const;
export type KeptBack = (typeof KEPT_BACK)[number];

/** A table that names a person and is not in the file of their data. */
export interface KeptBackTable {
  table: PgTable;
  is: KeptBack;
  why: string;
}
