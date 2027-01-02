import { type LessonFileRow } from './upload.js';

interface WithFiles {
  fileId?: string | null;
  moreFileIds?: readonly string[];
}

/** The files of an item, the first one first. None for an item of another kind. */
export const filesOfItem = ({ fileId, moreFileIds = [] }: WithFiles): string[] =>
  fileId ? [fileId, ...moreFileIds] : [];

/** The same as files. One that is not there any more is left out. */
export const lessonFilesIn = (
  files: ReadonlyMap<string, LessonFileRow>,
  item: WithFiles,
): LessonFileRow[] => filesOfItem(item).flatMap((id) => files.get(id) ?? []);
