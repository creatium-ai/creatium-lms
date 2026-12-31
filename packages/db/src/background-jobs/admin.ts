import { recordAudit } from '../audit.js';
import { mayChangeInstall } from '../mail-settings.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import type { Database } from '../sign-in.js';
import { requestRetry } from './retry.js';
import type { JobName } from './runs.js';

export function retryAsAdmin(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  job: JobName,
  runId: string,
) {
  return db.transaction(async (tx) => {
    if (!(await mayChangeInstall(tx, actor, policy))) {
      return 'not_allowed' as const;
    }
    const result = await requestRetry(tx, job, runId);
    if (result === 'requested') {
      await recordAudit(tx, actor, {
        action: 'background_job.retry_requested',
        targetId: actor.organisationId,
        details: { job },
      });
    }
    return result;
  });
}
