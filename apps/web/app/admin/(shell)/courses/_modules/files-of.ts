import type { ItemContentInput, LessonFile } from '@open-lms/contracts';
import type { ShownContent } from '../../../../_api/course-shape';

export type FileContent = Extract<ShownContent, { kind: 'file' }>;

/** The files of a lesson, in order. */
export const filesIn = ({ file, more = [] }: FileContent): LessonFile[] => [file, ...more];

/** An uploaded file never changes: another one has another id. */
export const partsOf = (content: ShownContent): object =>
  content.kind === 'file'
    ? { kind: content.kind, fileIds: filesIn(content).map(({ fileId }) => fileId) }
    : content;

/** The files as they are sent. The others are only spoken of by who knows them. */
export const sentFiles = ({ file, more }: FileContent): ItemContentInput => ({
  kind: 'file',
  fileId: file.fileId,
  ...(more && { moreFileIds: more.map(({ fileId }) => fileId) }),
});
