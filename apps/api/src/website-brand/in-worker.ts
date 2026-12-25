import { Worker } from 'node:worker_threads';
import { type Given, type Found, type Job, type RunJob } from './jobs.js';

/** What the website may cost: the time to read it, and the memory. */
const MOST_MS = 2000;
const MEMORY = { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 };
/** To load the code, on a very busy server too. */
const START_MS = 10_000;

/** For the whole server. */
const AT_ONCE = 2;
const MOST_WAITING = 8;

/** Too many websites are being read just now. */
export class TooBusy extends Error {}

const isBuilt = import.meta.url.endsWith('.js');
const FILE = new URL(isBuilt ? './worker.js' : './worker-from-source.mjs', import.meta.url);

type Said = { isStarted: true } | { found: unknown };

/** One job in a thread of its own, which is ended with it. */
function runOne(job: Job, given: unknown): Promise<unknown> {
  const worker = new Worker(FILE, {
    workerData: { job, given },
    resourceLimits: MEMORY,
    // Not those of the server, which load its tracing.
    execArgv: [],
    // It reads the text of strangers, so it knows none of the server's settings. What runs the
    // source asks for a few of the computer's.
    env: isBuilt ? {} : process.env,
  });
  let timer: NodeJS.Timeout | undefined;
  const found = new Promise<unknown>((resolve, reject) => {
    timer = setTimeout(() => reject(new TooBusy()), START_MS);
    // Before it has started, what goes wrong is ours. This changes nothing once it has.
    worker.on('error', reject);
    worker.on('message', (said: Said) => {
      if ('found' in said) {
        resolve(said.found);
        return;
      }
      const giveUp = () => resolve(undefined);
      clearTimeout(timer);
      timer = setTimeout(giveUp, MOST_MS);
      worker.off('error', reject).on('error', giveUp).on('exit', giveUp);
    });
  });
  return found.finally(async () => {
    clearTimeout(timer);
    await worker.terminate();
  });
}

let running = 0;
const waiting: (() => void)[] = [];

async function place(): Promise<void> {
  if (running < AT_ONCE) {
    running += 1;
    return;
  }
  if (waiting.length >= MOST_WAITING) {
    throw new TooBusy();
  }
  // Whoever is done hands its place on, so `running` stays as it is.
  await new Promise<void>((resolve) => waiting.push(resolve));
}

function leave(): void {
  const next = waiting.shift();
  if (next) {
    next();
  } else {
    running -= 1;
  }
}

/** Runs a job beside the server, which goes on answering whatever the website sent. */
export const inWorker: RunJob = async <J extends Job>(job: J, given: Given<J>) => {
  await place();
  try {
    return (await runOne(job, given)) as Found<J> | undefined;
  } finally {
    leave();
  }
};
