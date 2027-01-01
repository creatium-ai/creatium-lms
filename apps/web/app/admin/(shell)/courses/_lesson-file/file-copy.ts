import { MAX_FILES_OF_LESSON, type LessonFile } from '@open-lms/contracts';
import { FILE_LABEL } from '../../../../_api/lesson-file';
import { readableSize } from '../_upload/amounts';

/** What becomes of a file that got there and is in no lesson. */
export const MAY_BE_KEPT = 'The LMS may keep it for a day.';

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
    sending: { title: 'Stop sending the file?', message: 'Nothing of it is kept.' },
    copying: { title: 'Stop copying the file?', message: 'The file is not added.' },
    /** All of it is there by then, whatever becomes of the answer. */
    checking: {
      title: 'Close before the check is done?',
      message: `The file is not added. ${MAY_BE_KEPT}`,
    },
  },
  /** Elsewhere than on this computer: see `_cloud-file`. */
  copying: (from: string): string => `Copying from ${from}`,
  cancelCopy: 'Cancel',
  open: 'Open the file',
  replace: 'Replace the file',
  replaceButton: 'Replace',
  replacing: 'Replacing…',
  addMore: 'Add more files',
  changeFiles: 'Change the files',
  several: {
    title: 'Files',
    lead: 'Learners see them in this order, and open or download each one.',
    done: 'With more than one file, the lesson is done as soon as the learner opens it.',
    full: `A lesson holds at most ${MAX_FILES_OF_LESSON} files.`,
    actions: (fileName: string): string => `Actions for ${fileName}`,
    remove: 'Remove',
    save: 'Use these files',
  },
} as const;

/** "PDF, 2.4 MB". */
export const aboutFile = ({ contentType, byteSize }: LessonFile): string =>
  `${FILE_LABEL[contentType]}, ${readableSize(byteSize)}`;
