import { type SavedItem, type SavedModule } from '@open-lms/contracts';
import { type ItemAt } from '@open-lms/db';
import { ApiError } from '../errors.js';

/** An uploaded file is kept by its id, compared as the database writes it. */
export const toFileValues = ({ fileId }: { fileId: string }) => ({
  kind: 'file' as const,
  contentUrl: null,
  completionRule: 'on_confirm' as const,
  fileId: fileId.toLowerCase(),
});

/** The same for another company's file and one that was removed. `path` is where it was named. */
export const noSuchLessonFile = (path: string): ApiError =>
  new ApiError('not_found', 'There is no such file. Upload it again.', [
    { path, message: 'This file is not there any more. Upload it again, or choose another one.' },
  ]);

/** Says which of the items sent names the file that is not there. */
export function fileGone(modules: readonly SavedModule[], fileId: string): ApiError {
  const isIt = ({ content }: SavedItem) =>
    content?.kind === 'file' && content.fileId.toLowerCase() === fileId;
  const module = modules.findIndex(({ items }) => items.some(isIt));
  const item = modules[module]?.items.findIndex(isIt) ?? 0;
  return noSuchLessonFile(`modules.${module}.items.${item}.content.fileId`);
}

/** The file is for the place of a page that someone wrote on after the file was uploaded. */
export const pageChangedSince = ({ module, item }: ItemAt): ApiError =>
  new ApiError('item_changed', 'A page was changed after the file for its place was uploaded', [
    {
      path: `modules.${module}.items.${item}.content.fileId`,
      message: 'Look at the page first. To replace it all the same, upload the file again.',
    },
  ]);
