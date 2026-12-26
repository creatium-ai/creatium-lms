import { MAX_LISTED_FILES } from './limits.js';

interface PackageList {
  paths: readonly string[];
  /** How many lessons play it. Each has a list of all its files. */
  lessons: number;
}

/** Whether all lists of files together have more files than one course may have. */
export function isListedTooOften(lists: readonly PackageList[]): boolean {
  let files = 0;
  for (const { paths, lessons } of lists) {
    files += paths.length * lessons;
  }
  return files > MAX_LISTED_FILES;
}
