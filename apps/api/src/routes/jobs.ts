import { BackgroundJobs, JobParams, JobRetryBody, JobRetryResult } from '@open-lms/contracts';
import { readJobsAsAdmin, retryAsAdmin, type Database, type JobName } from '@open-lms/db';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import { describeJobs } from '../jobs/list.js';
import { mayUseOwnMail } from '../modules/mail-settings/install.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';
import { checkInstall } from './mail.js';

const path = '/admin/jobs';
const access = 'platform.manage';
const policy = peoplePolicy(access);
const changed = 'job_changed';

async function listJobs(db: Database, organisationId: string, workers: ReadonlySet<JobName>) {
  const result = await readJobsAsAdmin(db, organisationId, mayUseOwnMail);
  if (result === 'not_allowed') {
    throw refusalOf(result);
  }
  return { items: describeJobs(result.runs, workers, result.importState) };
}

export function registerJobRoutes(
  api: Api,
  db: () => Database,
  workers: ReadonlySet<JobName> = new Set(),
): void {
  const beforeBody = () => checkInstall(db);
  api.route({
    method: 'get',
    path,
    access,
    beforeBody,
    response: BackgroundJobs,
    handler: ({ principal }) => listJobs(db(), principal.organisationId, workers),
  });
  api.route({
    method: 'post',
    path: path + '/:job/retry',
    access,
    beforeBody,
    params: JobParams,
    body: JobRetryBody,
    response: JobRetryResult,
    errors: [changed],
    handler: async ({ principal, requestId, params, body }) => {
      const { job } = params;
      const actor = actorOf(principal, requestId);
      const result = workers.has(job)
        ? await retryAsAdmin(db(), actor, policy, job, body.runId)
        : 'refused';
      if (result === 'not_allowed') {
        throw refusalOf(result);
      }
      if (result === 'refused') {
        throw new ApiError(changed, 'This job changed. Reload the page to see how it did.');
      }
      return { result };
    },
  });
}
