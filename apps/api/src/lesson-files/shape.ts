import { type LessonFile } from '@open-lms/contracts';
import { type LessonFileRow } from '@open-lms/db';

/** Only a ready file is ever told of, and a ready row has a type and a time. */
export const toLessonFile = (file: LessonFileRow): LessonFile => ({
  fileId: file.id,
  fileName: file.fileName,
  byteSize: file.byteSize,
  contentType: file.contentType as LessonFile['contentType'],
  uploadedAt: (file.readyAt as Date).toISOString(),
});
