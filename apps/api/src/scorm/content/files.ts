import { type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { type Request, type RequestHandler, type Response } from 'express';
import { type Database, type ScormAddress, type ScormFile } from '@open-lms/db';
import { ApiError } from '../../errors.js';
import { type ByteRange, type ObjectStore } from '../../storage/object-store.js';
import { limitStreams } from '../../storage/stream-limits.js';
import { collisionKey } from '../package/entry-name.js';
import { addressOf } from './address.js';
import { filePolicy } from './headers.js';
import { type noteOpened } from './opened.js';
import { rangeOf } from './range.js';
import { type ContentSettings } from './settings.js';

// SCORM and cmi5 share a store. Leave room for a page's roughly 100 HTTP/2 streams at once.
const streamFile = limitStreams(128);

export interface FilesOptions {
  db: Database;
  store: ObjectStore;
  settings: ContentSettings;
}

/** Finds a file of the package that a launch plays, by the launch's address and the file's name. */
export type FindFile = (
  db: Database,
  address: ScormAddress,
  pathKey: string,
) => Promise<ScormFile | undefined>;

const nothingHere = () => new ApiError('not_found', 'There is nothing at this address');

/** The name a request asks for, as the package's files are listed. */
const pathKeyOf = (parts: unknown): string =>
  collisionKey((Array.isArray(parts) ? parts : [parts]).join('/').normalize('NFC'));

// A service worker outlives its page and sees the address of every other one on its origin, so
// none is served. The database refuses a name with a NUL.
const isServable = (req: Request, pathKey: string): boolean =>
  req.get('service-worker') === undefined && !pathKey.includes('\0');

async function openFile(
  store: ObjectStore,
  file: ScormFile,
  range: ByteRange | undefined,
  signal: AbortSignal,
): Promise<Readable> {
  const object = await store.get(file.storageKey, range, signal);
  if (!object) {
    throw new Error('a file of a package is missing from storage');
  }
  const expected = range ? range.end - range.start + 1 : file.size;
  if (object.length !== expected) {
    object.body.destroy();
    throw new Error('a file of a package is not as it was stored');
  }
  return object.body;
}

function describe(res: Response, file: ScormFile, range?: ByteRange): void {
  // Not through `set`, which adds UTF-8 to a text type: the file may say it is something else.
  res.setHeader('Content-Type', file.contentType);
  res.status(range ? 206 : 200).set({
    'Content-Length': String(range ? range.end - range.start + 1 : file.size),
    'Accept-Ranges': 'bytes',
    ...(range && { 'Content-Range': `bytes ${range.start}-${range.end}/${file.size}` }),
  });
}

type Find = (req: Request, pathKey: string, res: Response) => Promise<ScormFile | undefined>;

/** One file of a package, when `find` has one for the request. */
export function sendFound(
  { store, settings }: Pick<FilesOptions, 'store' | 'settings'>,
  find: Find,
): RequestHandler {
  const policy = filePolicy(settings);
  return async (req, res) => {
    const pathKey = pathKeyOf(req.params.path);
    const file = isServable(req, pathKey) ? await find(req, pathKey, res) : undefined;
    if (!file) {
      throw nothingHere();
    }
    res.set('Content-Security-Policy', policy);
    const range = rangeOf(req.get('range'), file.size);
    if (range === 'unsatisfiable') {
      res.status(416).set('Content-Range', `bytes */${file.size}`).end();
      return;
    }
    if (req.method === 'HEAD') {
      describe(res, file, range);
      res.end();
      return;
    }
    await streamFile(file.userId, res, async (signal) => {
      const body = await openFile(store, file, range, signal);
      if (res.destroyed) {
        body.destroy();
        return;
      }
      describe(res, file, range);
      // The reader leaving part way is not a failure; a store that breaks off is seen by the
      // reader as a cut connection.
      await pipeline(body, res).catch(() => res.destroy());
    });
  };
}

/** One file of the package, for as long as the launch's owner may learn. */
export const serveFile = (
  options: FilesOptions,
  find: FindFile,
  onOpened?: ReturnType<typeof noteOpened>,
): RequestHandler =>
  sendFound(options, async (req, pathKey, res) => {
    const address = addressOf(options.settings, req);
    const file = address && (await find(options.db, address, pathKey));
    if (address && file?.completes) {
      await onOpened?.(req, res, { address, pathKey });
    }
    return file;
  });
