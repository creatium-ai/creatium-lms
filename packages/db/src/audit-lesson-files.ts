import { oneOf } from './audit-roles.js';
import { LESSON_FILE_TYPES } from './schema/lesson-files.js';

type FileUploaded = { contentType: (typeof LESSON_FILE_TYPES)[number] };

export interface LessonFileAudit {
  'lesson_file.uploaded': FileUploaded;
  /** It was not a PDF, Word file or slide deck, so nothing of it was kept. */
  'lesson_file.refused': Record<string, never>;
}

export const LESSON_FILE_DETAILS = {
  'lesson_file.uploaded': ({ contentType }: FileUploaded): FileUploaded => ({
    contentType: oneOf(LESSON_FILE_TYPES, contentType, 'a file type'),
  }),
  'lesson_file.refused': (): Record<string, never> => ({}),
};

export const LESSON_FILE_TARGETS = {
  'lesson_file.uploaded': 'lesson_file',
  'lesson_file.refused': 'lesson_file',
} as const satisfies Record<keyof LessonFileAudit, string>;
