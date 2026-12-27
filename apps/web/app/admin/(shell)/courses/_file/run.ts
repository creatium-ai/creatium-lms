import type { ImportedCourse } from '../../../../_api/course-file-answer';
import { FILE_COPY } from '../_copy/course-file';
import { follow, teller, type UploadRun } from '../_package/follow';
import type { FileKeys } from './keys';
import { lookAtFile } from './look';
import { notStored } from '../_package/refusal-of';
import { isUnclear, lookText, refusalText } from './refusals';
import type { SendCourseFile } from './send';

export interface FileDone {
  kind: 'done';
  made: ImportedCourse;
}
export type FileRun = UploadRun<FileDone> & { send: SendCourseFile; keys: FileKeys };

/** Whatever breaks on the way, the page gets an end to show. */
async function sent(run: FileRun, key: string, onSent: (bytes: number) => void) {
  try {
    return await run.send({ file: run.file, key }, onSent, run.signal);
  } catch {
    return notStored('unexpected');
  }
}

/** Looks inside the file, sends it, and says what came of it. */
export async function runCourseFile(run: FileRun): Promise<void> {
  const { file, keys } = run;
  const { show, refuse } = teller(run);
  show({ kind: 'looking', fileName: file.name });
  const problem = await lookAtFile(file);
  if (problem) {
    refuse([lookText(problem)]);
    return;
  }
  const key = await keys.of(file);
  const progress = follow(run, show);
  progress.onSent(0);
  const end = await sent(run, key, progress.onSent);
  progress.stop();
  if (end.ok || end.code === 'conflict') {
    keys.forget(key);
  }
  if (end.ok) {
    show({ kind: 'done', made: end.made });
  } else {
    const how = { ...end, allSent: progress.allSent() };
    refuse([refusalText(how)], isUnclear(how) ? FILE_COPY.unclear(file.name) : undefined);
  }
}
