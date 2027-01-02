import type { JobName, JobResult } from '@open-lms/db';
import { tracedWork } from '@open-lms/logger';

interface Counts {
  succeeded: number;
  failed: number;
}

/** One round of a background job. */
export type Work = () => Promise<Counts | void>;

export function outcome(counts: Counts | void): JobResult {
  const failures = counts?.failed ?? 0;
  if (failures === 0) {
    return { outcome: 'worked', failures };
  }
  return { outcome: counts?.succeeded ? 'partly' : 'failed', failures };
}

/** The same round, seen as one span by an operator who has a collector. */
export const tracedRound =
  (name: JobName, work: Work): Work =>
  () =>
    tracedWork({
      name: `job ${name}`,
      attributes: { 'open_lms.job.name': name },
      work,
      describe: (counts) => {
        const result = outcome(counts);
        return {
          failed: result.outcome === 'failed',
          attributes: {
            'open_lms.job.outcome': result.outcome,
            'open_lms.job.failures': result.failures,
          },
        };
      },
    });
