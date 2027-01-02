'use client';

import { useClosing } from '../_upload/useClosing';
import { FILE_COPY } from './file-copy';
import type { FileUpload } from './useFileUpload';

/** Closing the dialog of a file, which is asked first while the file is on its way. */
export function useFileClosing({ stage, cancel }: FileUpload, onClose: () => void) {
  const during = stage.kind === 'checking' || stage.kind === 'copying' ? stage.kind : 'sending';
  const isSending = stage.kind === during;
  const words = FILE_COPY.closing[during];
  return { isSending, ...useClosing({ isSending, words, cancel, onClose }) };
}
