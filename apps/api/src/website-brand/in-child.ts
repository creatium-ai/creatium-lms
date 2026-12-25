import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { type Given, type Found, type Job, type RunJob } from './jobs.js';

/** What the website may cost: the time to read it, and the memory. */
const MOST_MS = 2000;
const MOST_MB = 128;
/** To load the code, on a very busy server too. */
const START_MS = 15_000;

/** For the whole server. */
const AT_ONCE = 2;
const MOST_WAITING = 8;

/** Too many websites are being read just now. */
export class TooBusy extends Error {}

const isBuilt = import.meta.url.endsWith('.js');
const FILE = new URL(isBuilt ? './child.js' : './child-from-source.mjs', import.meta.url);

const start = () =>
  fork(fileURLToPath(FILE), [], {
    // Not the flags of the server, which load its tracing.
    execArgv: [`--max-old-space-size=${MOST_MB}`],
    // It reads the text of strangers, so it knows none of the server's settings. What runs the
    // source asks for a few of the computer's.
    env: isBuilt ? {} : process.env,
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });

/** One job in a process of its own, which is ended with it. */
function runOne(job: Job, given: unknown): Promise<unknown> {
  const child = start();
  let timer: NodeJS.Timeout | undefined;
  const found = new Promise<unknown>((resolve, reject) => {
    // Before it is ready, what goes wrong is ours. This changes nothing once it was.
    let fail = () => reject(new Error('The process that reads websites did not start'));
    child.on('error', () => fail());
    child.on('exit', () => fail());
    timer = setTimeout(() => reject(new TooBusy()), START_MS);
    child.once('message', () => {
      fail = () => resolve(undefined);
      clearTimeout(timer);
      timer = setTimeout(fail, MOST_MS);
      child.once('message', (said: { found: unknown }) => resolve(said.found));
      child.send({ job, given });
    });
  });
  return found.finally(() => {
    clearTimeout(timer);
    child.kill('SIGKILL');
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

/**
 * Runs a job beside the server, which goes on answering whatever the website sent. In a process
 * and not a thread: a thread that is out of memory can end the whole server with it.
 */
export const inChild: RunJob = async <J extends Job>(job: J, given: Given<J>) => {
  await place();
  try {
    return (await runOne(job, given)) as Found<J> | undefined;
  } finally {
    leave();
  }
};
