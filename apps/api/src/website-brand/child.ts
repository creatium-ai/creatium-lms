import { JOBS, MOST_FOUND, sizeOf, type Job } from './jobs.js';

/** What the server asks for. It ends this process as soon as it has the answer. */
interface Asked {
  job: Job;
  given: unknown;
}

process.once('message', ({ job, given }: Asked) => {
  const found = (JOBS[job] as (given: unknown) => unknown)(given);
  process.send?.({ found: sizeOf(found) <= MOST_FOUND[job] ? found : undefined });
});
process.send?.('ready');
