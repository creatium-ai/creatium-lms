import type { LessonFile } from '@open-lms/contracts';

const OFFICE = 'application/vnd.openxmlformats-officedocument';
export const WORD = `${OFFICE}.wordprocessingml.document` as const;
export const SLIDES = `${OFFICE}.presentationml.presentation` as const;
export const FILE_ID = '99999999-9999-4999-8999-999999999901';

/** A PDF the LMS keeps, changed by what a test passes. */
export const aLessonFile = (changes: Partial<LessonFile> = {}): LessonFile => ({
  fileId: FILE_ID,
  fileName: 'Price list.pdf',
  byteSize: 2_400_000,
  contentType: 'application/pdf',
  uploadedAt: '2026-12-20T10:00:00.000Z',
  ...changes,
});

/** What an item has that is this file. */
export const fileContent = (changes: Partial<LessonFile> = {}) => ({
  kind: 'file' as const,
  file: aLessonFile(changes),
});
