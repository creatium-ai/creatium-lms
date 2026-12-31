import { eq } from 'drizzle-orm';
import { recordAudit } from '../audit.js';
import { mayChangeInstall } from '../mail-settings.js';
import { importState } from '../move/claim.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import { organisations } from '../schema.js';
import type { Database } from '../sign-in.js';
import { requestRetry } from './retry.js';
import { readJobs, type JobName } from './runs.js';

export type { ImportState } from '../move/claim.js';

export function readJobsAsAdmin(
  db: Database,
  organisationId: string,
  allowed: (db: Database) => Promise<boolean>,
) {
  return db.transaction(
    async (tx) => {
      const [own] = await tx
        .select({ id: organisations.id })
        .from(organisations)
        .where(eq(organisations.id, organisationId));
      if (!own || !(await allowed(tx))) {
        return 'not_allowed' as const;
      }
      return { runs: await readJobs(tx), importState: await importState(tx) };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}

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
    if (job === 'company-import' && (await importState(tx, true)) !== 'ready') {
      return 'refused' as const;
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
