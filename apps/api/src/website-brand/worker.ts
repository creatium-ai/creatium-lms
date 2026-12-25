import { parentPort, workerData } from 'node:worker_threads';
import { JOBS, type Job } from './jobs.js';

const { job, given } = workerData as { job: Job; given: unknown };
// The time counts from here: starting is not the website's doing.
parentPort?.postMessage({ isStarted: true });
parentPort?.postMessage({ found: (JOBS[job] as (given: unknown) => unknown)(given) });
