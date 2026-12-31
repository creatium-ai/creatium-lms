import { stopAll, type StopJob } from '../jobs/stop-all.js';

/** Starts the jobs that need the file store once its bucket is there. What it returns stops them. */
export function startStorageSweeps(
  prepare: (stopping: AbortSignal) => Promise<void>,
  start: () => StopJob[],
): () => Promise<void> {
  const stopping = new AbortController();
  const started = prepare(stopping.signal).then(() => (stopping.signal.aborted ? [] : start()));
  return async () => {
    stopping.abort();
    await stopAll(await started);
  };
}
