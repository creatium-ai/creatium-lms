import { follow, teller, type UploadRun } from '../_package/follow';
import type { FileKeys } from './keys';
import { notStored } from '../_package/refusal-of';
import { isUnclear, type End } from './refusals';
import type { SendFile } from './send';

export interface FileDone<Made> {
  kind: 'done';
  made: Made;
}
/** How a course is made from one kind of file. */
export interface FileWay<Made> {
  /** Why the file cannot be one, in words, before any of it is sent. */
  look: (file: File) => Promise<string | null>;
  send: SendFile<Made>;
  /** Why the LMS made no course of it. */
  refusal: (end: End) => string;
  /** The title for when nobody knows whether it did. */
  unclear: (fileName: string) => string;
}
export type FileRun<Made> = UploadRun<FileDone<Made>> & FileWay<Made> & { keys: FileKeys };

/** Whatever breaks on the way, the page gets an end to show. */
async function sent<Made>(run: FileRun<Made>, key: string, onSent: (bytes: number) => void) {
  try {
    return await run.send({ file: run.file, key }, onSent, run.signal);
  } catch {
    return notStored('unexpected');
  }
}

/** Looks inside the file, sends it, and says what came of it. */
export async function runFile<Made>(run: FileRun<Made>): Promise<void> {
  const { file, keys } = run;
  const { show, refuse } = teller(run);
  show({ kind: 'looking', fileName: file.name });
  const problem = await run.look(file);
  if (problem) {
    refuse([problem]);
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
    refuse([run.refusal(how)], isUnclear(how) ? run.unclear(file.name) : undefined);
  }
}
