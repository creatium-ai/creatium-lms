'use client';

import { MAX_TITLE_LENGTH, type LessonFile } from '@open-lms/contracts';
import { useRef } from 'react';
import { newId } from '../../../../_ui/new-id';
import type { CloudPick } from '../_cloud-file/cloud-api';
import { runCopy } from '../_cloud-file/run-copy';
import { oneLine } from '../_modules/draft';
import { useOneUpload, type OneUpload } from '../_upload/useOneUpload';
import { FILE_COPY } from './file-copy';
import { NO_FILE, runFile, type FileState } from './run';
import { sendFile } from './send';

/** A file of this computer, or one that was picked elsewhere. */
export type FileSource = File | CloudPick;

export type FileUpload = FileState &
  OneUpload<FileSource> & {
    /** What the LMS keeps now, once it has all of it. */
    file: LessonFile | null;
  };

/** The upload of a file for a lesson. */
export function useFileUpload(): FileUpload {
  const attempt = useRef<string | undefined>(undefined);
  const { state, choose, ...upload } = useOneUpload<FileState, FileSource>({
    start: NO_FILE,
    run: ({ file, ...run }) => {
      if (!(file instanceof File)) {
        return runCopy({ ...run, file });
      }
      const key = attempt.current;
      return runFile({
        ...run,
        file,
        send: (sent, onSent, signal) => sendFile(sent, onSent, signal, key),
      });
    },
    words: FILE_COPY,
  });
  const file = state.stage.kind === 'ready' ? state.stage.file : null;
  return {
    ...state,
    ...upload,
    file,
    choose: (picked) => {
      attempt.current = newId();
      choose(picked);
    },
  };
}

/** What a lesson is called until someone names it: its file, without what comes after the dot. */
export const titleFrom = (fileName: string): string =>
  oneLine(fileName.replace(/\.[^.]+$/, ''))
    .slice(0, MAX_TITLE_LENGTH)
    .trim();
