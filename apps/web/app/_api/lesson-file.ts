import type { LessonFile, LessonFileType } from '@open-lms/contracts';

/** What people call each type of file a lesson can be. */
export const FILE_LABEL: Readonly<Record<LessonFileType, string>> = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'Slides',
};

/**
 * The most any install can be set to take. Each has a limit of its own, usually far lower, which
 * only the API knows: it refuses what is over that.
 */
export const MAX_LESSON_FILE_BYTES = 1024 * 1024 * 1024;

/** What a list knows of a lesson that is a file, to say its type. */
export interface FileShown {
  fileType?: LessonFileType;
  /** Set for a lesson with several, in place of the type. */
  fileCount?: number;
}

type Typed = Pick<LessonFile, 'contentType'>;
type FileContent = { kind: 'file'; file: Typed; more?: readonly Typed[] };

const shownOf = ({ file, more = [] }: FileContent): FileShown =>
  more.length > 0 ? { fileCount: more.length + 1 } : { fileType: file.contentType };

/** Nothing for what is not a lesson file. A video can have a file too, of another type. */
export const fileShownOf = (content: FileContent | { kind: string }): FileShown =>
  content.kind === 'file' && 'file' in content ? shownOf(content) : {};

/** What a list calls it: its type, or how many there are. */
export const fileLabel = ({ fileType, fileCount }: FileShown): string | undefined =>
  fileCount ? `${fileCount} files` : fileType && FILE_LABEL[fileType];

/** Where its author opens an uploaded file. */
export const authorFilePath = (fileId: string): string =>
  `/admin-api/lesson-files/${encodeURIComponent(fileId)}/file`;
