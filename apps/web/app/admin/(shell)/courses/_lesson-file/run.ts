import type { LessonFile } from '@open-lms/contracts';
import { MAX_LESSON_FILE_BYTES } from '../../../../_api/lesson-file';
import { isLost } from '../_package/run';
import { follow, type Moving } from '../_upload/follow';
import type { UploadRun } from '../_upload/useOneUpload';
import type { FileRefusal } from './refusals';
import type { SendFile } from './send';

export type FileStage =
  | { kind: 'choosing' }
  | ({ kind: 'sending'; fileName: string } & Moving)
  | { kind: 'checking'; fileName: string }
  /** From where the author picked it. Its name may only be known once it is here. */
  | { kind: 'copying'; fileName: string | null; from: string }
  /** The LMS keeps it for a day, until something that has it is saved. */
  | { kind: 'ready'; file: LessonFile };

export interface FileState {
  stage: FileStage;
  /** The file that was not taken and why, until another is chosen. */
  refused: ({ fileName: string } & FileRefusal) | null;
}

export const NO_FILE: FileState = { stage: { kind: 'choosing' }, refused: null };

export interface FileRun extends UploadRun<FileState> {
  send: SendFile;
}

function wrongWith({ size }: File): string | null {
  if (size === 0) {
    return 'empty';
  }
  return size > MAX_LESSON_FILE_BYTES ? 'payload_too_large' : null;
}

/** Sends one file, and says what came of it. */
export async function runFile({ file, send, now, signal, onChange }: FileRun): Promise<void> {
  const { name: fileName, size: totalBytes } = file;
  const show = (state: FileState) => (signal.aborted ? undefined : onChange(state));
  const at = (stage: FileStage) => show({ stage, refused: null });
  const refuse = (why: FileRefusal) => show({ ...NO_FILE, refused: { fileName, ...why } });

  const wrong = wrongWith(file);
  if (wrong) {
    refuse({ code: wrong });
    return;
  }
  const progress = follow({
    totalBytes,
    now,
    onMove: (moving) => at({ kind: 'sending', fileName, ...moving }),
    onAllSent: () => at({ kind: 'checking', fileName }),
  });
  progress.onSent(0);
  const end = await send(file, progress.onSent, signal);
  progress.stop();
  if (end.ok) {
    at({ kind: 'ready', file: end.file });
  } else {
    // Every byte had gone, so the LMS may have kept the file without being heard.
    const isLostAfter = progress.allSent() && isLost(end.code);
    refuse({ code: isLostAfter ? 'lost_after' : end.code, limit: end.limit });
  }
}
