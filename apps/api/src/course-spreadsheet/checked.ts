import { createHash } from 'node:crypto';
import { type TitleHere } from '@open-lms/db';

const sha256 = (what: string | Buffer): string => createHash('sha256').update(what).digest('hex');

/** Stands for this file and for how many courses had each of its titles, and for nothing else. */
export const seenKey = (file: Buffer, here: readonly TitleHere[]): string =>
  sha256(JSON.stringify([sha256(file), here.map(({ title, courses }) => [title, courses]).sort()]));

/** Stands for one import of this file. A key made up by the caller finds nothing of its own. */
export const importKey = (send: string, file: Buffer): string => `${send}:${sha256(file)}`;
