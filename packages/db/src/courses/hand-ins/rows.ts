import { and, desc, eq } from 'drizzle-orm';
import { handIns } from '../../schema.js';
import { type Database } from '../../sign-in.js';

export type HandInRow = typeof handIns.$inferSelect;
export type HandInFormat = HandInRow['format'];

/** What is handed in: what was written, or the address of a link. */
export interface Work {
  format: HandInFormat;
  body: string;
}

/** Every version of one person's work, the newest first. */
export const versionsOf = (
  db: Database,
  { organisationId, attemptId }: Pick<HandInRow, 'organisationId' | 'attemptId'>,
): Promise<HandInRow[]> =>
  db
    .select()
    .from(handIns)
    .where(and(eq(handIns.organisationId, organisationId), eq(handIns.attemptId, attemptId)))
    .orderBy(desc(handIns.number));

/** Nothing waits for a trainer and nothing was accepted. `newest` is undefined for a first one. */
export const canHandIn = (newest: HandInRow | undefined): boolean =>
  newest === undefined || newest.decision === 'revise';
