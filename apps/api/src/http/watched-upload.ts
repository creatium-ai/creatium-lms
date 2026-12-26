import { Transform, type TransformCallback } from 'node:stream';
import { ApiError } from '../errors.js';

const MAX_IDLE_MS = 60_000;

const wentQuiet = (): ApiError =>
  new ApiError('validation_failed', 'The upload stopped arriving. Try again.');

export interface WatchRules {
  maxBytes: number;
  /** What to say of an upload that passes `maxBytes`. */
  tooLarge: () => Error;
  /** How long nothing may arrive before the upload is given up. */
  maxIdleMs?: number;
  /** Told of every byte that came through, when the caller wants the sum. */
  counted?: { bytes: number };
}

/** Counts what comes through. Ends an upload that gets too large, or that sends nothing for long. */
export function watchedUpload({
  maxBytes,
  tooLarge,
  maxIdleMs = MAX_IDLE_MS,
  counted = { bytes: 0 },
}: WatchRules): Transform {
  const through = new Transform({
    transform(chunk: Buffer, _encoding, done: TransformCallback) {
      idle.refresh();
      counted.bytes += chunk.length;
      done(counted.bytes > maxBytes ? tooLarge() : null, chunk);
    },
  });
  const idle = setTimeout(() => through.destroy(wentQuiet()), maxIdleMs);
  through.once('close', () => clearTimeout(idle));
  return through;
}
