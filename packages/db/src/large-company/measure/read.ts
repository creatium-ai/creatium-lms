import { type Database } from '../../sign-in.js';
import { type Subjects } from './subjects.js';

/** What one screen reads, through the functions its API route calls. */
export interface Read {
  name: string;
  /** What its p95 may take on the large company. */
  budgetMs: number;
  run: (db: Database, subjects: Subjects) => Promise<unknown>;
}

/** A read one person does: it has the scope of who asks. */
export const read = (name: string, budgetMs: number, run: Read['run']): Read => ({
  name,
  budgetMs,
  run,
});
