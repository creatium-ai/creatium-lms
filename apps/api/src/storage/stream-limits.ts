import { type Response } from 'express';
import { ApiError } from '../errors.js';

interface Line {
  open: number;
  waiting: Set<() => void>;
}

// A seek or a page of small files can briefly overlap the requests it replaces.
const WAIT_MS = 1000;

type Send = (signal: AbortSignal) => Promise<void>;

function waitForPlace({ waiting }: Line, res: Response): Promise<boolean> {
  return new Promise((resolve) => {
    const ready = () => finish(true);
    const stop = () => finish(false);
    const timer = setTimeout(stop, WAIT_MS);
    function finish(admitted: boolean) {
      clearTimeout(timer);
      res.off('close', stop);
      waiting.delete(ready);
      resolve(admitted);
    }
    waiting.add(ready);
    res.once('close', stop);
  });
}

// The reader can leave while storage is still opening the file, before there is a body to close.
async function whileConnected(res: Response, send: Send, release: () => void) {
  const abort = new AbortController();
  const close = () => {
    abort.abort();
    release();
  };
  res.once('close', close);
  try {
    if (!res.destroyed) {
      await send(abort.signal);
    }
  } catch (err) {
    const cause = err instanceof ApiError ? err.cause : err;
    if (!abort.signal.aborted || !(cause instanceof Error && cause.name === 'AbortError')) {
      throw err;
    }
  } finally {
    res.off('close', close);
    if (!abort.signal.aborted) {
      release();
    }
  }
}

/** Per learner, across all their addresses. At most one more batch may wait, without storage. */
export function limitStreams(most: number) {
  const lines = new Map<string, Line>();
  return async (userId: string, res: Response, send: Send): Promise<void> => {
    if (res.destroyed) {
      return;
    }
    const line = lines.get(userId) ?? { open: 0, waiting: new Set<() => void>() };
    if (line.open < most) {
      lines.set(userId, line);
      line.open += 1;
    } else if (line.waiting.size >= most || !(await waitForPlace(line, res))) {
      if (!res.destroyed) {
        throw new ApiError('too_many_requests', 'Too many requests at once. Try again shortly.');
      }
      return;
    }
    await whileConnected(res, send, () => {
      // Hand the place straight to the oldest waiter so a new arrival cannot take it first.
      const next = line.waiting.values().next().value;
      if (next) {
        next();
      } else {
        line.open -= 1;
        if (line.open === 0) {
          lines.delete(userId);
        }
      }
    });
  };
}
