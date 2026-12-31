'use server';

import { JobKey, JobRetryBody } from '@open-lms/contracts';
import { retryJob } from '../../../../_api/jobs';
import { loadMe } from '../../../../_api/me';
import { canOpen } from '../../../_menu/access';
import { entryByKey } from '../../../_menu/menu';

export async function askAgain(key: string, runId: string) {
  const user = await loadMe();
  // These may pass, and say nothing about what the admin may do.
  if (user.kind === 'unavailable' || user.kind === 'error') {
    return 'unavailable';
  }
  const job = JobKey.safeParse(key);
  const body = JobRetryBody.safeParse({ runId });
  if (
    user.kind !== 'ok' ||
    !canOpen(user.me, entryByKey('jobs')) ||
    !job.success ||
    !body.success
  ) {
    return 'refused';
  }
  const answer = await retryJob(job.data, body.data.runId);
  if (answer.ok) {
    return 'requested';
  }
  if (answer.kind === 'forbidden') {
    return 'refused';
  }
  return answer.kind === 'changed' ? 'changed' : 'unavailable';
}
