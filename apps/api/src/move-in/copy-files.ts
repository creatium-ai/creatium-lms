import { Readable } from 'node:stream';
import { readMovedFiles, type Database, type MovedFile, type MovedFileName } from '@open-lms/db';
import { type MediaStore } from '../storage/media-store.js';
import { PLACES } from './clear-files.js';
import { inParts } from './in-parts.js';
import { OldLmsTrouble, type OldFile, type OldLms, type Trouble } from './old-lms.js';
import { patiently, type Enough, type Patience } from './patiently.js';

const MIB = 1024 * 1024;
/** Storage takes at most this many parts of one file. */
const MOST_PARTS = 10_000;
/** The other storage or this one may be restarting. After this, somebody has to look. */
const STUCK_MS = 15 * 60_000;
/** For a small file or one part. A connection that is slower than this would take days. */
const SLOW_MS = 10 * 60_000;

/**
 * One file keeps the whole move from going on, and which one. `file_missing`: the old LMS says
 * that it lost it. `file_stuck`: it did not get from there to the storage here for a long time.
 */
export class FileStopped extends Error {
  constructor(
    readonly trouble: 'file_missing' | 'file_stuck',
    readonly file: MovedFileName,
    options?: ErrorOptions,
  ) {
    super(`a file could not be copied: ${trouble}, ${file.of} ${file.id}`, options);
    this.name = 'FileStopped';
  }
}

export interface FilesCopy {
  db: Database;
  old: OldLms;
  key: string;
  organisationId: string;
  store: MediaStore;
  patience: Patience;
  /** Called after each file. A restart goes on after it. */
  reached: (after: MovedFileName) => Promise<void>;
  partBytes?: number;
  /** For tests. */
  stuckMs?: number;
  slowMs?: number;
}

/**
 * The list comes from the rows that were copied, but those came from another server too. So a file
 * only ever goes to a place of the company that arrives, among files of its own kind: the clean-up of
 * another kind would take it away with one of theirs.
 */
function requireOwnPlace({ of, key }: MovedFile, organisationId: string): void {
  const [kind, owner, ...rest] = key.split('/');
  const plain = rest.length > 0 && !rest.some((part) => part === '..' || part === '.');
  if (kind !== PLACES[of] || owner !== organisationId || !plain) {
    throw new Error('A file outside the place of its company was refused');
  }
}

/** Whatever breaks off while bytes are flowing is worth another try. */
async function flowing<T>(copy: () => Promise<T>): Promise<T> {
  try {
    return await copy();
  } catch (cause) {
    throw cause instanceof OldLmsTrouble ? cause : new OldLmsTrouble('later', { cause });
  }
}

async function open(copy: FilesCopy, { of, id, path, size }: MovedFile, from = 0) {
  const name = of === 'video' || of === 'file' ? { of, id } : { of, id, path };
  const file = await copy.old.file(copy.key, name, from);
  if (file.length !== undefined && file.length !== size - from) {
    file.body.destroy();
    throw new OldLmsTrouble('not_an_lms');
  }
  return file;
}

/** Breaks off a file that only drips in, so that it is asked for again and then given up. */
async function inTime<T>(
  { slowMs = SLOW_MS }: FilesCopy,
  body: Readable,
  work: () => Promise<T>,
): Promise<T> {
  const timer = setTimeout(() => body.destroy(new Error('a file came too slowly')), slowMs);
  try {
    return await work();
  } finally {
    clearTimeout(timer);
  }
}

async function copySmall(copy: FilesCopy, file: MovedFile): Promise<void> {
  const { body } = await open(copy, file);
  const { key, size: length, contentType } = file;
  const put = () => copy.store.put(key, body, { length, contentType });
  await inTime(copy, body, put).finally(() => body.destroy());
}

interface Upload {
  id: string;
  partBytes: number;
  /** How many parts storage has. */
  done: number;
}

async function sendParts(copy: FilesCopy, file: MovedFile, upload: Upload, { body }: OldFile) {
  const parts = inParts(body, upload.partBytes);
  try {
    while (upload.done * upload.partBytes < file.size) {
      const length = Math.min(upload.partBytes, file.size - upload.done * upload.partBytes);
      const part = { body: Readable.from(parts.next(), { objectMode: false }), length };
      const put = () => copy.store.putPart(file.key, upload.id, upload.done + 1, part);
      await inTime(copy, body, put);
      upload.done += 1;
    }
  } finally {
    body.destroy();
  }
}

async function join({ store }: FilesCopy, { key, size }: MovedFile, { id }: Upload) {
  const parts = (await store.parts(key, id)) ?? [];
  const bytes = parts.reduce((sum, { byteSize }) => sum + byteSize, 0);
  if (bytes !== size || !(await store.complete(key, id, parts))) {
    throw new Error('Storage does not have every part of a file');
  }
}

/** In parts, so that a file that breaks off goes on from its last whole part. */
async function copyLarge(copy: FilesCopy, file: MovedFile, partBytes: number): Promise<void> {
  const { store, patience } = copy;
  const enough: Enough = { afterMs: copy.stuckMs ?? STUCK_MS };
  const id = await patiently(() => flowing(() => store.start(file.key)), patience, enough);
  const upload: Upload = { id, partBytes, done: 0 };
  const rest = async () =>
    sendParts(copy, file, upload, await open(copy, file, upload.done * partBytes));
  try {
    await patiently(() => flowing(rest), patience, { ...enough, at: () => upload.done });
    await join(copy, file, upload);
  } catch (err) {
    // What is left behind is only space, and the reason to stop is worth more.
    await store.abort(file.key, id).catch(() => undefined);
    throw err;
  }
}

/** A file only gets its place in storage when it is whole, so one that is there is copied. */
async function bring(copy: FilesCopy, file: MovedFile): Promise<void> {
  const { store, patience, partBytes = 16 * MIB, organisationId } = copy;
  const enough: Enough = { afterMs: copy.stuckMs ?? STUCK_MS };
  requireOwnPlace(file, organisationId);
  const has = await patiently(() => flowing(() => store.sizeOf(file.key)), patience, enough);
  if (has === file.size) {
    return;
  }
  const part = Math.max(partBytes, Math.ceil(file.size / MOST_PARTS));
  await (file.size > part
    ? copyLarge(copy, file, part)
    : patiently(() => flowing(() => copySmall(copy, file)), patience, enough));
}

const STOPS: Partial<Record<Trouble, FileStopped['trouble']>> = {
  file_missing: 'file_missing',
  later: 'file_stuck',
};

async function copyFile(copy: FilesCopy, file: MovedFile): Promise<void> {
  try {
    await bring(copy, file);
  } catch (cause) {
    const trouble = cause instanceof OldLmsTrouble && STOPS[cause.trouble];
    if (!trouble || copy.patience.signal.aborted) {
      throw cause;
    }
    const { of, id, path } = file;
    throw new FileStopped(trouble, { of, id, path }, { cause });
  }
}

/** Copies the files that the copied rows name, one after the other, from after `from` on. */
export async function copyFiles(copy: FilesCopy, from: MovedFileName | null): Promise<void> {
  let after = from;
  do {
    const page = await readMovedFiles(copy.db, copy.organisationId, after);
    for (const file of page.files) {
      await copyFile(copy, file);
      await copy.reached({ of: file.of, id: file.id, path: file.path });
    }
    after = page.next;
  } while (after);
}
