import { setTimeout as sleep } from 'node:timers/promises';
import { CreateBucketCommand, HeadBucketCommand, S3ServiceException } from '@aws-sdk/client-s3';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { s3Client, type S3Settings } from './s3-store.js';

const statusOf = (err: unknown) =>
  err instanceof S3ServiceException ? err.$metadata.httpStatusCode : undefined;

interface Waiting {
  tries?: number;
  everyMs?: number;
  signal?: AbortSignal;
}

/** Makes the bucket when it is missing, as on a new Compose install. An existing one is kept. */
export async function ensureBucket(settings: S3Settings, signal?: AbortSignal): Promise<void> {
  const client = s3Client(settings);
  const Bucket = settings.bucket;
  const options = { abortSignal: signal };
  try {
    await client.send(new HeadBucketCommand({ Bucket }), options);
  } catch (err) {
    if (signal?.aborted || statusOf(err) !== 404) {
      throw err;
    }
    await client.send(new CreateBucketCommand({ Bucket }), options).catch((failed: unknown) => {
      // Another API instance made it first.
      if (statusOf(failed) !== 409) {
        throw failed;
      }
    });
  } finally {
    client.destroy();
  }
}

/** Says whether to go on: a stop cuts it short. */
const pause = (ms: number, signal?: AbortSignal): Promise<boolean> =>
  sleep(ms, undefined, { signal }).then(
    () => true,
    () => false,
  );

/** Keeps trying for ten minutes, because the file store may start after the API. A stop ends it. */
export async function prepareBucket(
  ensure: () => Promise<void>,
  log: Log,
  { tries = 60, everyMs = 10_000, signal }: Waiting = {},
): Promise<void> {
  function warnIfNeeded(attempt: number, err: unknown) {
    if (!signal?.aborted && (attempt === 1 || attempt === tries)) {
      log({ level: 'warn', msg: 'the storage bucket is not ready', error: reasonOf(err) });
    }
  }

  for (let attempt = 1; attempt <= tries && !signal?.aborted; attempt++) {
    try {
      await ensure();
      return;
    } catch (err) {
      warnIfNeeded(attempt, err);
    }
    if (!(await pause(attempt < tries ? everyMs : 0, signal))) {
      return;
    }
  }
}
