import { JOBS, type Job } from './jobs.js';

/** What the server asks for. It ends this process as soon as it has the answer. */
interface Asked {
  job: Job;
  given: unknown;
}

process.once('message', ({ job, given }: Asked) => {
  process.send?.({ found: (JOBS[job] as (given: unknown) => unknown)(given) });
});
process.send?.('ready');
