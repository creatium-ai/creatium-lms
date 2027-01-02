import { type Dirent } from 'node:fs';
import { readdir, rm, rmdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { UPLOAD_FILE, UPLOAD_FOLDER } from './receive.js';

const HOUR_MS = 60 * 60 * 1000;
/** Far more than the hour an upload may take, as another API may use the same folder. */
const OLD_MS = 6 * HOUR_MS;

const isUpload = (entry: Dirent): boolean =>
  entry.isDirectory() && entry.name.startsWith(UPLOAD_FOLDER);

/** The file grows for as long as something arrives, and the folder is as old as its start. */
async function lastChange(folder: string): Promise<number> {
  const file = await stat(join(folder, UPLOAD_FILE)).catch(() => stat(folder));
  return file.mtimeMs;
}

/** Only what an upload writes: with anything else in it, the folder is not ours and stays. */
async function removeUpload(folder: string): Promise<void> {
  const entries = await readdir(folder, { withFileTypes: true });
  if (entries.some((entry) => entry.name !== UPLOAD_FILE || !entry.isFile())) {
    throw new Error('unexpected entry in upload folder');
  }
  await rm(join(folder, UPLOAD_FILE), { force: true });
  await rmdir(folder);
}

/** Removes the uploads of an API that stopped before it could. */
export async function removeOldUploads(log: Log, parent = tmpdir()): Promise<void> {
  let removed = 0;
  for (const { name } of (await readdir(parent, { withFileTypes: true })).filter(isUpload)) {
    const folder = join(parent, name);
    try {
      if (Date.now() - (await lastChange(folder)) > OLD_MS) {
        await removeUpload(folder);
        removed += 1;
      }
    } catch (err) {
      log({ level: 'warn', msg: 'old upload not removed', folder: name, error: reasonOf(err) });
    }
  }
  if (removed > 0) {
    log({ level: 'info', msg: 'old uploads removed', uploads: removed });
  }
}

/** Looks now and every idle hour. Stopping waits for the scan already in progress. */
export function startOldUploadSweep(log: Log) {
  let running: Promise<void> | undefined;
  const sweep = () => {
    running ??= removeOldUploads(log)
      .catch((err: unknown) => {
        log({ level: 'warn', msg: 'old uploads not looked for', error: reasonOf(err) });
      })
      .finally(() => {
        running = undefined;
      });
  };
  sweep();
  const timer = setInterval(sweep, HOUR_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
    return running;
  };
}
