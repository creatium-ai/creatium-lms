import { MAX_LISTED_BYTES, MAX_LISTED_FILES } from './limits.js';

interface PackageList {
  paths: readonly string[];
  /** How many lessons play it. Each has a list of all its files. */
  lessons: number;
}

/** Which limit all lists of files together are over: how many files they have, or their names. */
export function listedOver(lists: readonly PackageList[]): 'files' | 'names' | undefined {
  let files = 0;
  let bytes = 0;
  for (const { paths, lessons } of lists) {
    files += paths.length * lessons;
    bytes += paths.reduce((sum, path) => sum + Buffer.byteLength(path), 0) * lessons;
  }
  if (files > MAX_LISTED_FILES) {
    return 'files';
  }
  return bytes > MAX_LISTED_BYTES ? 'names' : undefined;
}
