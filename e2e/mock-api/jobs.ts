import { randomUUID } from 'node:crypto';
import { JOB_LABELS, JobKey, JobRetryBody, type BackgroundJob } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Call, Route, State } from './people.ts';

const access = 'platform.manage';

function initial(job: BackgroundJob['job']): BackgroundJob {
  const blocked = job === 'company-import';
  const turnedOff = job === 'ready-made-courses';
  const canRetry = job === 'mail';
  const failed = blocked || turnedOff || canRetry;
  const startedAt = new Date(Date.now() - 300_000).toISOString();
  return {
    job,
    name: JOB_LABELS[job],
    outcome: failed ? 'failed' : 'worked',
    runId: randomUUID(),
    startedAt,
    finishedAt: startedAt,
    lastSuccess: failed ? null : startedAt,
    failures: failed ? 2 : 0,
    errorCode: failed ? 'work_failed' : null,
    canRetry,
    ...(turnedOff && { turnedOff: true }),
    ...(blocked && { importBlocked: true }),
    retryRequested: false,
  };
}

function list(state: State) {
  state.jobs ??= JobKey.options.map(initial);
  return state.jobs;
}

function retry({ state, body }: Call, [key]: string[]): Answer {
  const job = list(state).find((item) => item.job === key);
  if (!job) {
    return failure('validation_failed');
  }
  const seen = JobRetryBody.safeParse(body);
  if (!seen.success) {
    return failure('validation_failed');
  }
  if (job.runId !== seen.data.runId || (!job.canRetry && !job.retryRequested)) {
    return failure('job_changed');
  }
  const result = job.retryRequested ? 'already_requested' : 'requested';
  job.canRetry = false;
  job.retryRequested = true;
  return { status: 200, body: { result } };
}

export const JOB_ROUTES: Route[] = [
  {
    method: 'GET',
    pattern: /^\/admin\/jobs$/,
    access,
    run: ({ state }) => ({ status: 200, body: { items: list(state) } }),
  },
  { method: 'POST', pattern: /^\/admin\/jobs\/([^/]+)\/retry$/, access, run: retry },
];
