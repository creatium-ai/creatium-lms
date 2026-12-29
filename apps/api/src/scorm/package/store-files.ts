import { addAbortSignal } from 'node:stream';
import { type ObjectStore } from '../../storage/object-store.js';
import { contentTypeOf } from './content-types.js';
import { type PackageFile, type ZipListing } from './zip.js';

/** A file as stored: what the content server needs to serve it without asking storage first. */
export interface StoredFile {
  name: string;
  size: number;
  contentType: string;
}

const AT_ONCE = 4;
const HOUR_MS = 60 * 60 * 1000;

/** Renew even during a single slow write. After a pause, workers wait for the same renewal. */
function watchUpload(renew: () => Promise<void>) {
  const controller = new AbortController();
  const { signal } = controller;
  let next = Date.now() + HOUR_MS;
  let pending: Promise<void> | undefined;
  const check = () => {
    if (!signal.aborted && !pending && Date.now() >= next) {
      next = Date.now() + HOUR_MS;
      pending = renew()
        .catch((err: unknown) => controller.abort(err))
        .finally(() => {
          pending = undefined;
        });
    }
    return pending;
  };
  const timer = setInterval(check, HOUR_MS);
  timer.unref();
  return {
    signal,
    check,
    async stop() {
      clearInterval(timer);
      await pending;
      signal.throwIfAborted();
    },
  };
}

async function storeOne(
  listing: ZipListing,
  file: PackageFile,
  store: ObjectStore,
  prefix: string,
  signal?: AbortSignal,
): Promise<StoredFile> {
  const { name, size } = file;
  const contentType = contentTypeOf(name);
  const body = listing.open(file);
  try {
    if (signal) {
      addAbortSignal(signal, body);
    }
    await store.put(`${prefix}${name}`, body, { length: size, contentType });
    return { name, size, contentType };
  } finally {
    body.destroy();
  }
}

/**
 * Unpacks every file into storage under `prefix`, a few at a time. After the first failure no
 * new file is started, and the call settles only once every copy has stopped, so a caller that
 * then removes the prefix leaves nothing behind.
 */
export async function storeFiles(
  listing: ZipListing,
  store: ObjectStore,
  prefix: string,
  renew?: () => Promise<void>,
): Promise<StoredFile[]> {
  const watch = renew && watchUpload(renew);
  const queue = [...listing.files];
  const stored: StoredFile[] = [];
  let failed = false;
  const worker = async (): Promise<void> => {
    try {
      for (let file = queue.shift(); file && !failed; file = queue.shift()) {
        if (watch) {
          await watch.check();
          watch.signal.throwIfAborted();
          if (failed) {
            return;
          }
        }
        stored.push(await storeOne(listing, file, store, prefix, watch?.signal));
      }
    } catch (err) {
      failed = true;
      throw err;
    }
  };
  const results = await Promise.allSettled(Array.from({ length: AT_ONCE }, worker));
  await watch?.stop();
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) {
    throw failure.reason;
  }
  return stored.sort((a, b) => (a.name < b.name ? -1 : 1));
}
