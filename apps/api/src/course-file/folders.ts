import { collisionKey, foldersOf } from '../scorm/package/entry-name.js';

/** Whether files with these names sit in more folders than that, counted as an import does. */
export function hasMoreFolders(names: readonly string[], most: number): boolean {
  const folders = new Set<string>();
  return names.some((name) => {
    foldersOf(name).forEach((folder) => folders.add(collisionKey(folder)));
    return folders.size > most;
  });
}
