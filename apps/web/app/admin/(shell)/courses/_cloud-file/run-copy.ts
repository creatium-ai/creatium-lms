import { NO_FILE, type FileState } from '../_lesson-file/run';
import type { UploadRun } from '../_upload/useOneUpload';
import { copyFile, type CloudPick } from './cloud-api';

/** The answer that never came may have been a yes, and the sign-in is used up by then. */
const UNHEARD = new Set(['unreachable', 'unexpected']);

/** Has the LMS copy one file, and says what came of it. */
export async function runCopy({
  file,
  signal,
  onChange,
}: UploadRun<FileState, CloudPick>): Promise<void> {
  const { fileName, from } = file;
  const show = (state: FileState) => (signal.aborted ? undefined : onChange(state));
  show({ stage: { kind: 'copying', fileName, from }, refused: null });
  const end = await copyFile(file, signal);
  if (end.ok) {
    show({ stage: { kind: 'ready', file: end.data }, refused: null });
    return;
  }
  const code = UNHEARD.has(end.code) ? 'copy_lost' : end.code;
  const why = { code, limit: end.limit, isUsed: true };
  show({ ...NO_FILE, refused: { fileName: fileName ?? from, ...why } });
}
