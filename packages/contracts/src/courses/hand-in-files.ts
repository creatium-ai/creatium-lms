import { z } from 'zod';
import { AttemptParams } from './attempt.js';
import { CourseParams } from './course.js';
import { FileName } from './file-name.js';
import { LESSON_FILE_TYPES } from './lesson-file.js';

const MIB = 1024 ** 2;

export const HAND_IN_FILE_LIMITS = {
  /** In one version. */
  files: 5,
  fileBytes: 5 * MIB,
  /** What one person can have in the files of all their assignments. */
  allFileBytes: 50 * MIB,
} as const;

/** The `path` of a detail: this one file has more bytes than one may have. */
export const HAND_IN_FILE_TOO_LARGE = 'fileBytes';

/** What a file can be, as learned from its bytes: PDF, Word, PowerPoint, Excel, PNG or JPEG. */
export const HAND_IN_FILE_TYPES = [
  ...LESSON_FILE_TYPES,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
] as const;
export const HandInFileType = z.enum(HAND_IN_FILE_TYPES);
export type HandInFileType = z.infer<typeof HandInFileType>;

/** A file beside someone's work. The file itself has an address of its own. */
export const HandInFile = z.object({
  id: z.guid(),
  name: z.string(),
  type: HandInFileType,
  size: z.int().min(1),
});
export type HandInFile = z.infer<typeof HandInFile>;

/** `fileId` is made by the page, so a file that is sent again is kept once. */
export const MyHandInFileParams = AttemptParams.extend({ fileId: z.guid() });
export type MyHandInFileParams = z.infer<typeof MyHandInFileParams>;

/** The file is the raw body. Its name is only shown: what it is, is told from the bytes. */
export const KeepHandInFileQuery = z.object({ fileName: FileName });
export type KeepHandInFileQuery = z.infer<typeof KeepHandInFileQuery>;

export const HandInFileParams = CourseParams.extend({ handInId: z.guid(), fileId: z.guid() });
export type HandInFileParams = z.infer<typeof HandInFileParams>;
