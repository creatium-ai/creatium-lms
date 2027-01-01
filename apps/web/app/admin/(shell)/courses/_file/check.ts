import type { CheckedCourseFile } from '@open-lms/contracts';
import { follow, teller, type UploadRun } from '../_package/follow';
import { notStored } from '../_package/refusal-of';
import { lookAtFile } from './look';
import { lookText, refusalText } from './refusals';
import type { CheckEnd, SendToCheck } from './send';

export interface FileReady {
  kind: 'ready';
  file: File;
  checked: CheckedCourseFile;
}
export type CheckRun = UploadRun<FileReady> & { send: SendToCheck };

/** Nothing is made by a check, so whatever breaks it is never unclear. */
const refusalOfCheck = (end: Extract<CheckEnd, { ok: false }>): string =>
  refusalText({
    ...end,
    code: end.code === 'internal' ? 'unexpected' : end.code,
    allSent: false,
  });

/** Looks inside the file, sends it to be checked, and says what it would make. */
export async function runCheck(run: CheckRun): Promise<void> {
  const { file, send, signal } = run;
  const { show, refuse } = teller(run);
  show({ kind: 'looking', fileName: file.name });
  const problem = await lookAtFile(file);
  if (problem) {
    refuse([lookText(problem)]);
    return;
  }
  const progress = follow(run, show);
  progress.onSent(0);
  const end = await send(file, progress.onSent, signal).catch(() => notStored('unexpected'));
  progress.stop();
  if (end.ok) {
    show({ kind: 'ready', file, checked: end.checked });
  } else {
    refuse([refusalOfCheck(end)]);
  }
}
