'use client';

import type { LessonFile } from '@open-lms/contracts';
import { useState } from 'react';
import { fileAddress, type FileThere } from '../_client/lesson-file';
import type { LivePlayable } from './use-course';
import { useLook } from './use-file-there';

export const PDF = 'application/pdf';

export interface OpenedFile {
  live: LivePlayable;
  file: LessonFile;
  /** Opens the lesson again. */
  renew: () => void;
}

/** The browser saves it, and stays on this page also when the file does not come. */
function download(address: string): void {
  const link = document.createElement('a');
  link.href = address;
  link.download = '';
  link.click();
}

/** Opens a PDF in a tab, or saves another file, unless the lesson has a new one by now. */
export function useFileOpening({ live, file, renew }: OpenedFile) {
  const isPdf = file.contentType === PDF;
  const look = useLook({ file, at: live.at, renew });
  const [there, setThere] = useState<FileThere | null>(null);
  const open = async () => {
    if (isPdf) {
      // At once: a browser stops a tab that opens some time after the press.
      window.open(fileAddress(live.at, file.fileId), '_blank', 'noopener');
    }
    const found = await look();
    setThere(found);
    if (found === 'there' && !isPdf) {
      download(fileAddress(live.at, file.fileId, true));
    }
  };
  return { open, failed: there === 'failed', wasOpened: there === 'there' };
}
