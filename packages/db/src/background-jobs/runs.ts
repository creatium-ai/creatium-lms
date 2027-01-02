import { randomUUID } from 'node:crypto';
import { and, eq, getTableColumns, isNotNull, sql } from 'drizzle-orm';
import { backgroundJobs as jobs } from '../schema/background-jobs.js';
import type { Database } from '../sign-in.js';

export const JOB_NAMES = [
  'company-import',
  'mail',
  'next-courses',
  'course-places',
  'connector-sync',
  'overdue-moves',
  'course-previews',
  'coach-notes',
  'ready-made-courses',
  'video-files',
  'lesson-files',
  'package-files',
  'old-mail',
  'notifications',
  'lesson-pages',
  'course-backups',
  'webhooks',
  'scores-to-other-lms',
] as const;
export type JobName = (typeof JOB_NAMES)[number];

/** Long work on stored files: one server at a time. */
const ONE_AT_A_TIME: readonly JobName[] = [
  'package-files',
  'video-files',
  'lesson-files',
  'course-backups',
];

export interface JobResult {
  outcome: 'worked' | 'partly' | 'failed';
  failures: number;
}

const clock = sql`clock_timestamp()`;
const owner = (name: JobName, runId: string) => and(eq(jobs.name, name), eq(jobs.runId, runId));
const running = (name: JobName, runId: string) =>
  and(owner(name, runId), eq(jobs.outcome, 'running'));

export const stopped = sql`${jobs.outcome} = 'running' and ${jobs.heartbeatAt}
  <= clock_timestamp() - interval '2 minutes'`;

export const retryEligible = sql`(${jobs.outcome} = 'failed' or (${stopped}))`;
const requested = eq(jobs.retryRunId, jobs.runId);
const noRetryRunning = sql`(${jobs.retryRunId} is null or ${requested}
  or ${jobs.outcome} <> 'running' or (${stopped}))`;
const canStartFileSweep = sql`(${jobs.outcome} <> 'running' or (${stopped}))`;

export const readJobs = (db: Database) =>
  db
    .select({ ...getTableColumns(jobs), stopped: sql<boolean>`(${stopped})` })
    .from(jobs)
    .orderBy(jobs.name);

export async function startJob(db: Database, name: JobName, retryOnly = false) {
  const runId = randomUUID();
  const started = {
    runId,
    startedAt: clock,
    heartbeatAt: clock,
    finishedAt: null,
    outcome: 'running' as const,
    failures: 0,
    errorCode: null,
    retryRunId: null,
  };
  if (retryOnly) {
    const [record] = await db
      .update(jobs)
      .set({ ...started, retryRunId: jobs.runId })
      .where(and(eq(jobs.name, name), isNotNull(jobs.retryRunId), requested, retryEligible))
      .returning({ runId: jobs.runId });
    return record?.runId ?? null;
  }
  const [record] = await db
    .insert(jobs)
    .values({ name, ...started })
    .onConflictDoUpdate({
      target: jobs.name,
      set: {
        ...started,
        retryRunId: sql`case when ${requested} and ${retryEligible} then ${jobs.runId} end`,
      },
      setWhere: ONE_AT_A_TIME.includes(name)
        ? and(noRetryRunning, canStartFileSweep)
        : noRetryRunning,
    })
    .returning({ runId: jobs.runId });
  return record?.runId ?? null;
}

export async function heartbeatJob(db: Database, name: JobName, runId: string): Promise<void> {
  await db
    .update(jobs)
    .set({
      heartbeatAt: clock,
      retryRunId: sql`case when ${requested} then null else ${jobs.retryRunId} end`,
    })
    .where(running(name, runId));
}

export async function finishJob(
  db: Database,
  name: JobName,
  runId: string | null,
  { outcome, failures }: JobResult,
): Promise<void> {
  if (!runId) {
    return;
  }
  await db.transaction(async (tx) => {
    await tx
      .update(jobs)
      .set({
        outcome,
        finishedAt: clock,
        failures: Math.min(2_147_483_647, Math.max(0, failures)),
        errorCode: outcome === 'worked' ? null : 'work_failed',
        ...(outcome !== 'failed' && { retryRunId: null }),
      })
      .where(running(name, runId));
    if (outcome === 'worked') {
      await tx
        .update(jobs)
        .set({ lastSuccess: sql`greatest(${jobs.lastSuccess}, clock_timestamp())` })
        .where(eq(jobs.name, name));
    }
  });
}
