import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ApiError } from '../../errors.js';
import { type RawBody } from '../../http/raw-body.js';
import { isDiskFull, notStored } from '../../storage/storage-errors.js';
import { PackageRefused } from './problems.js';

// Three 512 MiB zips leave 512 MiB free on the chart's 2 GiB /tmp, even during import.
const MAX_UPLOADS = 3;
/** So that one company can never take every place where companies share an install. */
export const MAX_UPLOADS_OF_ONE = MAX_UPLOADS - 1;
const MAX_IDLE_MS = 60_000;
/** What the folder of an upload is called, before the part that differs, and its file in it. */
export const UPLOAD_FOLDER = 'lms-upload-';
export const UPLOAD_FILE = 'package.zip';
/** Whose upload holds a place now, one entry for each. */
const uploads: string[] = [];

export interface UploadRules {
  maxBytes: number;
  /** Whose upload it is, and how many they may have at once. */
  owner: string;
  mostOfOwner?: number;
  /** How long nothing may arrive before the upload loses its place. */
  maxIdleMs?: number;
}

export interface ReceivedUpload {
  path: string;
  bytes: number;
  /** Removes the file and its folder. Safe to call more than once. */
  discard(): Promise<void>;
}

const tooLarge = (): PackageRefused =>
  new PackageRefused({ code: 'too_large', message: 'The upload is larger than allowed' });

const wentQuiet = (): ApiError =>
  new ApiError('validation_failed', 'The upload stopped arriving. Try again.');

/** Counts what comes through. Ends an upload that gets too large, or that sends nothing for long. */
function watched(maxBytes: number, maxIdleMs: number, counted: { bytes: number }): Transform {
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

async function removeUpload(folder: string | undefined, owner: string): Promise<void> {
  try {
    if (folder) {
      await rm(folder, { recursive: true, force: true });
    }
  } finally {
    uploads.splice(uploads.indexOf(owner), 1);
  }
}

/**
 * Writes an upload to a file of its own, stopping as soon as it passes `maxBytes`. The declared
 * length is checked first, so an upload that says it is too large is refused before any byte.
 */
export async function receiveUpload(
  body: RawBody,
  { maxBytes, owner, mostOfOwner = MAX_UPLOADS, maxIdleMs = MAX_IDLE_MS }: UploadRules,
): Promise<ReceivedUpload> {
  if (body.length !== undefined && body.length > maxBytes) {
    throw tooLarge();
  }
  const theirs = uploads.filter((one) => one === owner).length;
  if (uploads.length >= MAX_UPLOADS || theirs >= mostOfOwner) {
    throw new ApiError('too_many_requests', 'Too many uploads at once. Try again shortly.');
  }
  uploads.push(owner);
  let folder: string | undefined;
  let removal: Promise<void> | undefined;
  const discard = () => (removal ??= removeUpload(folder, owner));
  try {
    folder = await mkdtemp(join(tmpdir(), UPLOAD_FOLDER));
    const path = join(folder, UPLOAD_FILE);
    const counted = { bytes: 0 };
    const through = watched(maxBytes, maxIdleMs, counted);
    try {
      await pipeline(body.open(through), createWriteStream(path, { flags: 'wx' }));
    } finally {
      // Its timer must not outlive the upload, also when nothing ever came through.
      through.destroy();
    }
    return { path, bytes: counted.bytes, discard };
  } catch (err) {
    await discard();
    throw isDiskFull(err) ? notStored(err) : err;
  }
}
