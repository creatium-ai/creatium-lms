import { pipeline } from 'node:stream/promises';
import { type Response } from 'express';

/** Whoever takes nothing for this long lets go of the file, as others wait for the place. */
const QUIET_MS = 30_000;
/** However steadily somebody reads. 50 MB in it are 85 kB a second. */
const SENT_WITHIN_MS = 10 * 60_000;

/**
 * Sends a file piece by piece, as joining them would hold it in memory twice. A slow reader
 * goes on, while one who stopped is cut off.
 */
export async function sendPieces(
  pieces: readonly Buffer[],
  res: Response,
  quietMs = QUIET_MS,
): Promise<void> {
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  res.set('Content-Length', String(length));
  // Bytes that leave start this again, also in the middle of a piece.
  res.setTimeout(quietMs, () => res.destroy());
  const signal = AbortSignal.timeout(SENT_WITHIN_MS);
  // It fails only when the caller left or was too slow. Nothing else can be answered then.
  await pipeline(pieces, res, { signal }).catch(() => res.destroy());
}
