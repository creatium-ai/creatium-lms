import 'server-only';
import { BackgroundJobs, JobRetryResult, type BackgroundJob } from '@open-lms/contracts';
import { callAdminApi, telling } from './admin-call';

const path = '/admin/jobs';

export const fetchJobs = () => callAdminApi({ path, shape: BackgroundJobs });

export const retryJob = (job: BackgroundJob['job'], runId: string) =>
  telling(
    { path: `${path}/${job}/retry`, method: 'POST', body: { runId }, shape: JobRetryResult },
    'job_changed',
    'changed',
  );
