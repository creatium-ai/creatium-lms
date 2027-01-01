'use client';

import type { LessonFile } from '@open-lms/contracts';
import { useEffect, useState } from 'react';
import { useFileUpload } from './useFileUpload';

const has = (files: readonly LessonFile[], { fileId }: LessonFile): boolean =>
  files.some((one) => one.fileId === fileId);

/** The files of one lesson while they are changed. What was sent goes to the end of the list. */
export function useFileList(start: readonly LessonFile[]) {
  const upload = useFileUpload();
  const [files, setFiles] = useState(start);
  const { file } = upload;
  // Only for a file that just came: `again` is a new function at every draw.
  useEffect(() => {
    if (file) {
      setFiles((now) => (has(now, file) ? now : [...now, file]));
      upload.again();
    }
  }, [file]);
  const remove = (gone: LessonFile) => setFiles((now) => now.filter((one) => one !== gone));
  /** One place up or down. */
  const move = (moved: LessonFile, by: 1 | -1) =>
    setFiles((now) => {
      const to = now.indexOf(moved) + by;
      const others = now.filter((one) => one !== moved);
      return [...others.slice(0, to), moved, ...others.slice(to)];
    });
  return { upload, files, remove, move };
}
