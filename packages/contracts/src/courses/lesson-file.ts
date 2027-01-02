import { z } from 'zod';
import { FileName } from './file-name.js';

/** What a file can be, as learned from its bytes: PDF, Word (.docx) or slides (.pptx). */
export const LESSON_FILE_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const;
export const LessonFileType = z.enum(LESSON_FILE_TYPES);
export type LessonFileType = z.infer<typeof LessonFileType>;

/** What an install takes when it sets no limit of its own. */
export const DEFAULT_LESSON_FILE_MB = 100;

/** The file itself is the raw body. Its name is only shown: what it is, is told from the bytes. */
export const UploadLessonFileQuery = z.object({ fileName: FileName, key: z.uuid().optional() });
export type UploadLessonFileQuery = z.infer<typeof UploadLessonFileQuery>;

/** How many files one lesson can hold. */
export const MAX_FILES_OF_LESSON = 20;

/** Name it in the `content` of an item within a day, or it is removed. */
export const LessonFile = z.object({
  fileId: z.guid(),
  fileName: z.string(),
  byteSize: z.int(),
  contentType: LessonFileType,
  uploadedAt: z.iso.datetime(),
});
export type LessonFile = z.infer<typeof LessonFile>;
