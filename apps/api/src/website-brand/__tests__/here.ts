import { JOBS, type RunJob } from '../jobs.js';

/** Runs a job without a process of its own: `in-child.test.ts` is about those. */
export const here: RunJob = (job, given) => Promise.resolve(JOBS[job](given as never) as never);
