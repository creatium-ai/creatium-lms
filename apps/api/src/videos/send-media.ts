import { type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { type Request, type Response } from 'express';
import { type MediaFile } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { toApiError } from '../http/error-handler.js';
import { type MediaStore } from '../storage/media-store.js';
import { type ByteRange } from '../storage/object-store.js';
import { openRange } from '../storage/read-range.js';
import { limitStreams } from '../storage/stream-limits.js';
import { rangeFor, STRETCH_BYTES } from './range.js';
import { storageUnavailable } from './storage-errors.js';

/** A player that takes nothing for this long is cut off; it asks again when it plays on. */
const IDLE_MS = 60_000;

// Six connections to one host, with room for a seek while earlier reads are closing.
const streamVideo = limitStreams(8);

export interface Sending {
  store: MediaStore;
  file: MediaFile;
  /** The file to be sent now. Throws once whoever holds the address may no longer watch. */
  check: () => Promise<Pick<MediaFile, 'storageKey'>>;
  /** Headers of the caller's own. They win over the ones a video gets. */
  headers?: Readonly<Record<string, string>>;
}

type Reading = Sending & { signal: AbortSignal };

/** What is being read from storage right now. It is closed as soon as the player has left. */
interface Open {
  body: Readable;
}

function writeHead(
  res: Response,
  { file, headers }: Pick<Sending, 'file' | 'headers'>,
  part: ByteRange | undefined,
): void {
  const { start, end } = part ?? wholeOf(file);
  res.status(part ? 206 : 200).set({
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Disposition': 'inline',
    'Content-Length': String(end - start + 1),
    'Content-Type': file.contentType,
    ...(part && { 'Content-Range': `bytes ${start}-${end}/${file.byteSize}` }),
    ...headers,
  });
}

const wholeOf = (file: MediaFile): ByteRange => ({ start: 0, end: file.byteSize - 1 });

async function stretchAt(
  { store, file, signal }: Reading,
  start: number,
  { end }: ByteRange,
): Promise<Readable> {
  const last = Math.min(end, start + STRETCH_BYTES - 1);
  return (await openRange(store, file.storageKey, { start, end: last }, signal)).body;
}

async function stillAllowed({ file, check }: Sending): Promise<void> {
  const now = await check().catch((err: unknown) => {
    throw toApiError(err);
  });
  if (now.storageKey !== file.storageKey) {
    throw new ApiError('playback_expired', 'This video was replaced');
  }
}

async function* bytesOf(sending: Reading, open: Open, range: ByteRange, res: Response) {
  for (let next = range.start + STRETCH_BYTES; !res.destroyed; next += STRETCH_BYTES) {
    try {
      yield* open.body;
    } catch (err) {
      if (res.destroyed) {
        return;
      }
      throw storageUnavailable(err);
    }
    if (next > range.end || res.destroyed) {
      return;
    }
    await stillAllowed(sending);
    if (!res.destroyed) {
      open.body = await stretchAt(sending, next, range);
    }
  }
}

async function send(sending: Reading, part: ByteRange | undefined, res: Response): Promise<void> {
  const range = part ?? wholeOf(sending.file);
  const open: Open = { body: await stretchAt(sending, range.start, range) };
  // Storage may be silent just then, and would be waited for.
  res.once('close', () => open.body.destroy());
  try {
    const bytes = bytesOf(sending, open, range, res);
    // Nothing is answered before the first bytes are here: a failure can still be told in words.
    const { value, done } = await bytes.next();
    if (done) {
      return;
    }
    writeHead(res, sending, part);
    res.setTimeout(IDLE_MS, () => res.destroy());
    await pipeline(async function* () {
      yield value;
      yield* bytes;
    }, res);
  } catch (err) {
    // Otherwise the player left or moved in the video, which it does all the time.
    if (err instanceof ApiError) {
      throw err;
    }
  } finally {
    open.body.destroy();
  }
}

/** Answers a player straight from storage, for as long as whoever it is may watch. */
export async function sendMedia(sending: Sending, req: Request, res: Response): Promise<void> {
  const { file } = sending;
  // The player may be on the web app's own address, which the default for all answers refuses.
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  const asked = rangeFor(req.get('range'), file.byteSize);
  if (asked === 'unsatisfiable') {
    res
      .status(416)
      .set({ 'Cache-Control': 'no-store', 'Content-Range': `bytes */${file.byteSize}` });
    res.end();
    return;
  }
  const part = asked === 'whole' ? undefined : asked;
  if (req.method === 'HEAD') {
    writeHead(res, sending, part);
    res.end();
    return;
  }
  await streamVideo(file.userId, res, (signal) => send({ ...sending, signal }, part, res));
}
