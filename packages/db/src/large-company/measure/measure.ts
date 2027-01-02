import { type Logger } from 'drizzle-orm';
import { type Database } from '../../sign-in.js';
import { type Read } from './read.js';
import { type Subjects } from './subjects.js';

/** What the database was asked. Given to the connection as its logger. */
export class Statements implements Logger {
  readonly asked: { text: string; values: unknown[] }[] = [];

  logQuery(text: string, values: unknown[]): void {
    this.asked.push({ text, values });
  }
}

export interface Measured {
  name: string;
  p50: number;
  p95: number;
  /** Statements of one run, those that open and close a transaction among them. */
  queries: number;
  budgetMs: number;
}

export interface MeasureRequest {
  db: Database;
  statements: Statements;
  subjects: Subjects;
  runs: number;
}

const WARM_UPS = 2;

/** The smallest time that this share of the runs did not go over. */
export function percentile(times: readonly number[], share: number): number {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)];
}

/** One read after the other on its own, after runs that only bring its rows into memory. */
export async function measureRead(
  { name, budgetMs, run }: Read,
  { db, statements, subjects, runs }: MeasureRequest,
): Promise<Measured> {
  for (let warmUp = 0; warmUp < WARM_UPS; warmUp += 1) {
    await run(db, subjects);
  }
  const times: number[] = [];
  const before = statements.asked.length;
  for (let nth = 0; nth < runs; nth += 1) {
    const began = performance.now();
    await run(db, subjects);
    times.push(performance.now() - began);
  }
  const queries = (statements.asked.length - before) / runs;
  return { name, p50: percentile(times, 0.5), p95: percentile(times, 0.95), queries, budgetMs };
}
