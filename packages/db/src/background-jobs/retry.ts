import { and, eq, sql } from 'drizzle-orm';
import { backgroundJobs as jobs } from '../schema/background-jobs.js';
import type { Database } from '../sign-in.js';
import { retryEligible, type JobName } from './runs.js';

export type RetryAnswer = 'requested' | 'already_requested' | 'refused';

export async function requestRetry(
  db: Database,
  name: JobName,
  runId: string,
): Promise<RetryAnswer> {
  const owner = and(eq(jobs.name, name), eq(jobs.runId, runId));
  const [requested] = await db
    .update(jobs)
    .set({ retryRunId: runId })
    .where(and(owner, sql`${jobs.retryRunId} is distinct from ${jobs.runId}`, retryEligible))
    .returning({ runId: jobs.runId });
  if (requested) {
    return 'requested';
  }
  const [seen] = await db.select({ retry: jobs.retryRunId }).from(jobs).where(owner);
  return seen?.retry === runId ? 'already_requested' : 'refused';
}
