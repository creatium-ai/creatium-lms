import { JOB_LABELS, type BackgroundJob } from '@open-lms/contracts';
import { JOB_NAMES, type ImportState, type JobName, type readJobs } from '@open-lms/db';

type Runs = Awaited<ReturnType<typeof readJobs>>;
type Run = Runs[number];
const FAILED = 'failed';

function outcomeOf(run: Run): BackgroundJob['outcome'] {
  if (run.stopped) {
    return 'stopped';
  }
  return run.outcome === 'partly' ? FAILED : run.outcome;
}

const never = {
  outcome: 'never',
  runId: null,
  startedAt: null,
  finishedAt: null,
  lastSuccess: null,
  failures: 0,
  errorCode: null,
  canRetry: false,
  retryRequested: false,
} as const;

/** Even the stored error code is untrusted text. Never copy it to a response. */
function lastRun(run: Run) {
  const retryRequested = run.retryRunId === run.runId;
  return {
    outcome: outcomeOf(run),
    runId: run.runId,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    lastSuccess: run.lastSuccess?.toISOString() ?? null,
    failures: run.failures,
    errorCode: run.errorCode ? ('work_failed' as const) : null,
    canRetry: !retryRequested && (run.outcome === FAILED || run.stopped),
    retryRequested,
  };
}

export function describeJobs(
  runs: Runs,
  workers: ReadonlySet<JobName>,
  importState: ImportState = 'none',
): BackgroundJob[] {
  return JOB_NAMES.map((job) => {
    const run = runs.find((row) => row.name === job);
    const item = { job, name: JOB_LABELS[job], ...(run ? lastRun(run) : never) };
    const importing = job === 'company-import';
    const turnedOff = !workers.has(job);
    if (turnedOff || (importing && importState !== 'ready')) {
      return {
        ...item,
        ...(turnedOff && { turnedOff: true }),
        ...(importing && importState === 'blocked' && { importBlocked: true }),
        canRetry: false,
        retryRequested: false,
      };
    }
    return item;
  });
}
