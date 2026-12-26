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
