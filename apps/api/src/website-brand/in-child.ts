import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { type Given, type Found, type Job, type RunJob } from './jobs.js';
import { TookTooLong, turns } from './turns.js';

/** What the website may cost: the time to read it, and the memory. */
const MOST_MS = 2000;
const MOST_MB = 64;
/** What is new is kept apart from the rest, three times this much. */
const MOST_NEW_MB = 4;
/** To load the code, on a very busy server too. */
const START_MS = 15_000;

/** For the whole server. Who comes first is settled by the route, for a reading as a whole. */
const inTurn = turns(2, 8);

const isBuilt = import.meta.url.endsWith('.js');
const FILE = new URL(isBuilt ? './child.js' : './child-from-source.mjs', import.meta.url);

const start = () =>
  fork(fileURLToPath(FILE), [], {
    // Not the flags of the server, which load its tracing.
    execArgv: [`--max-old-space-size=${MOST_MB}`, `--max-semi-space-size=${MOST_NEW_MB}`],
    // It reads the text of strangers, so it knows none of the server's settings. What runs the
    // source asks for a few of the computer's.
    env: isBuilt ? {} : process.env,
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });

/** One job in a process of its own, which is ended with it. */
function runOne(job: Job, given: unknown, maxMs: number, signal?: AbortSignal): Promise<unknown> {
  if (signal?.aborted) {
    throw new TookTooLong();
  }
  const child = start();
  let timer: NodeJS.Timeout | undefined;
  let stop: () => void;
  const found = new Promise<unknown>((resolve, reject) => {
    const late = () => reject(new TookTooLong());
    stop = late;
    signal?.addEventListener('abort', stop, { once: true });
    // Before it is ready, what goes wrong is ours. This changes nothing once it was.
    let fail = () => reject(new Error('The process that reads websites did not start'));
    child.on('error', () => fail());
    child.on('exit', () => fail());
    timer = setTimeout(late, START_MS);
    child.once('message', () => {
      fail = () => resolve(undefined);
      clearTimeout(timer);
      timer = setTimeout(late, Math.min(MOST_MS, maxMs));
      child.once('message', (said: { found: unknown }) => resolve(said.found));
      child.send({ job, given });
    });
  });
  return found.finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    child.kill('SIGKILL');
  });
}

/** Runs a job beside the server, which goes on answering. Each has a process of its own. */
export async function inChild<J extends Job>(
  job: J,
  given: Given<J>,
  maxMs = MOST_MS,
  signal?: AbortSignal,
): Promise<Found<J> | undefined> {
  return (await inTurn({}, () => runOne(job, given, maxMs, signal), signal)) as
    Found<J> | undefined;
}

/** Cancel waiting and running parsers as soon as the caller leaves. */
export const jobsUntil =
  (gone: AbortSignal): RunJob =>
  (job, given) =>
    inChild(job, given, MOST_MS, gone);
