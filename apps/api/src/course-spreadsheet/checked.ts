import { createHash } from 'node:crypto';

const sha256 = (what: string | Buffer): string => createHash('sha256').update(what).digest('hex');

/** Stands for this file and these titles that were here, and for no others. */
export const seenKey = (file: Buffer, titles: readonly string[]): string =>
  sha256(JSON.stringify([sha256(file), [...titles].sort()]));

/** Stands for one import of this file. A key made up by the caller finds nothing of its own. */
export const importKey = (send: string, file: Buffer): string => `${send}:${sha256(file)}`;
