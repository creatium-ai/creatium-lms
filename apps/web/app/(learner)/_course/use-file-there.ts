'use client';

import type { LessonFile } from '@open-lms/contracts';
import { useCallback, useEffect, useState } from 'react';
import { fileAddress, lookAtFile, type FileThere } from '../_client/lesson-file';

export interface Kept {
  /** The file of the lesson, as it was opened. */
  file: LessonFile;
  /** The lesson in its course. */
  at: string;
  /** Opens the lesson again, which brings the file it has now. */
  renew: () => void;
}

/** Asks whether the lesson still has this file. If it has another, the lesson opens again. */
export function useLook({ file: { fileId }, at, renew }: Kept): () => Promise<FileThere> {
  return useCallback(async () => {
    const there = await lookAtFile(fileAddress(at, fileId));
    if (there === 'replaced') {
      renew();
    }
    return there;
  }, [at, fileId, renew]);
}

/** For a file that shows by itself: whether it can, or null until that is known. */
export function useFileThere(kept: Kept): { there: FileThere | null; look: () => void } {
  const look = useLook(kept);
  const [seen, setSeen] = useState<{ file: LessonFile; there: FileThere } | null>(null);
  const { file } = kept;
  useEffect(() => {
    let isLeft = false;
    void look().then((there) => (isLeft ? undefined : setSeen({ file, there })));
    return () => {
      isLeft = true;
    };
  }, [file, look]);
  // What was found of another file says nothing about this one.
  return { there: seen?.file === file ? seen.there : null, look: () => void look() };
}
