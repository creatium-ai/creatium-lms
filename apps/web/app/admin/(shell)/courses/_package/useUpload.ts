'use client';

import { useOneUpload, type OneUpload, type OneUploadOptions } from '../_upload/useOneUpload';
import type { UploadRun, UploadState } from './follow';
import { PACKAGE_COPY } from './package-copy';

export type Upload<Done> = UploadState<Done> & OneUpload;

/** The upload of a file that goes in as a whole: a package, or the file of a course. */
export function useUpload<Done>(
  begin: (run: UploadRun<Done>) => Promise<void>,
  words: OneUploadOptions<unknown>['words'] = PACKAGE_COPY,
): Upload<Done> {
  const { state, ...upload } = useOneUpload<UploadState<Done>>({
    start: { stage: { kind: 'choosing' }, refused: null },
    run: begin,
    words,
  });
  return { ...state, ...upload };
}
