import type { VideoUpload } from '@open-lms/contracts';
import type { UploadApi } from './api';
import type { DeskTools } from './desk-tools';
import type { RunEnd } from './ending';
import { createPace } from './pace';
import { runUpload, type Progress } from './run';

interface Sending {
  upload: VideoUpload;
  file: File;
  signal: AbortSignal;
}

/** Sends a file while no other tab does, and tells how far it is until it is stopped. */
export function sendAlone(
  { alone, wait, now }: Pick<DeskTools, 'alone' | 'wait' | 'now'>,
  api: UploadApi,
  sending: Sending,
  show: (progress: Progress, secondsLeft: number | null) => void,
): Promise<RunEnd | null> {
  const pace = createPace();
  const onProgress = (progress: Progress) => {
    if (!sending.signal.aborted) {
      show(progress, pace.secondsLeft(now(), progress.sentBytes, progress.totalBytes));
    }
  };
  return alone(sending.upload.uploadId, () => runUpload({ ...sending, api, wait, onProgress }));
}
