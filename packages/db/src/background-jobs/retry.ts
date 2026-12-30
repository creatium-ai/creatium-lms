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
  const [pending] = await db
    .select({ runId: jobs.runId })
    .from(jobs)
    .where(and(owner, eq(jobs.retryRunId, jobs.runId)));
  return pending ? 'already_requested' : 'refused';
}
