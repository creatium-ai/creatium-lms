import type { LessonFile } from '@open-lms/contracts';
import { FILE_LABEL } from '../../../../_api/lesson-file';
import { readableSize } from '../_upload/amounts';

export const FILE_COPY = {
  file: 'File',
  hint: 'PDF, Word (.docx) or PowerPoint (.pptx).',
  drop: 'Drag a file here',
  choose: 'Choose a file',
  /** The types are named right under it. */
  notTaken: (fileName: string): string => `${fileName} cannot be used. Choose one of these:`,
  checking: 'Checking the file',
  ready: 'The file is ready.',
  stalled: 'The upload has stopped moving. Check your connection, then try again.',
  retry: 'Try again',
  cancel: 'Cancel upload',
  cancelled: 'Upload canceled.',
  next: 'Ready for another file.',
  another: 'Choose another',
  closing: {
    title: 'Stop sending the file?',
    message: 'Nothing of it is kept.',
  },
  open: 'Open the file',
  replace: 'Replace the file',
  replaceButton: 'Replace',
  replacing: 'Replacing…',
} as const;

/** "PDF, 2.4 MB". */
export const aboutFile = ({ contentType, byteSize }: LessonFile): string =>
  `${FILE_LABEL[contentType]}, ${readableSize(byteSize)}`;
