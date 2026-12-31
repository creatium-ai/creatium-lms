'use server';

import { JobKey, JobRetryBody } from '@open-lms/contracts';
import { retryJob } from '../../../../_api/jobs';
import { loadMe } from '../../../../_api/me';
import { canOpen } from '../../../_menu/access';
import { entryByKey } from '../../../_menu/menu';

function said(answer: Awaited<ReturnType<typeof retryJob>>) {
  if (answer.ok) {
    return 'requested';
  }
  if (answer.kind === 'conflict' && answer.companyLimit) {
    // A company move holds everything for now.
    return { later: answer.companyLimit.message };
  }
  if (answer.kind === 'forbidden') {
    return 'refused';
  }
  return answer.kind === 'changed' ? 'changed' : 'unavailable';
}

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
  return said(await retryJob(job.data, body.data.runId));
}
