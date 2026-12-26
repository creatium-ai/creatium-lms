import { MAX_LISTED_BYTES, MAX_LISTED_FILES } from './limits.js';

interface PackageList {
  paths: readonly string[];
  /** How many lessons play it. Each has a list of all its files. */
  lessons: number;
}

/** Whether all lists of files together have more files, or longer names, than one course may have. */
export function isListedTooOften(lists: readonly PackageList[]): boolean {
  let files = 0;
  let bytes = 0;
  for (const { paths, lessons } of lists) {
    files += paths.length * lessons;
    bytes += paths.reduce((sum, path) => sum + Buffer.byteLength(path), 0) * lessons;
  }
  return files > MAX_LISTED_FILES || bytes > MAX_LISTED_BYTES;
}
