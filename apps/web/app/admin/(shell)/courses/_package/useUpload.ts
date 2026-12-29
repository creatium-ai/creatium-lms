'use client';

import { useOneUpload, type OneUpload } from '../_upload/useOneUpload';
import type { UploadRun, UploadState } from './follow';
import { PACKAGE_COPY } from './package-copy';

export type Upload<Done> = UploadState<Done> & OneUpload;

/** The upload of a file that goes in as a whole: a package, or the file of a course. */
export function useUpload<Done>(begin: (run: UploadRun<Done>) => Promise<void>): Upload<Done> {
  const { state, ...upload } = useOneUpload<UploadState<Done>>({
    start: { stage: { kind: 'choosing' }, refused: null },
    run: begin,
    words: PACKAGE_COPY,
  });
  return { ...state, ...upload };
}
