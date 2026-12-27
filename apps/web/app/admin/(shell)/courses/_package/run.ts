import type { ShownKind } from '../../../../_api/course-shape';
import { follow, teller, type UploadRun, type UploadState } from './follow';
import { lookAt } from './look';
import { lessonsOf, type AddedLessons } from './lessons';
import { lookText, refusalTexts } from './refusals';
import type { AddedPackage, PackageTarget, PackageToSend, SendPackage, StoredItem } from './send';

export interface PackageDone {
  kind: 'done';
  added: AddedPackage;
  lessons?: AddedLessons;
}
export type PackageState = UploadState<PackageDone>;
export type Stage = PackageState['stage'];

export interface PackageUse {
  /** What the upload replaces. */
  has: ShownKind | 'nothing';
  into: 'course' | 'module' | 'item';
  /** Where it goes, once the file is known to be a package. Null: there is no such place now. */
  target: () => Promise<PackageTarget | null>;
  /** Hears what a course is made of with the package in it. */
  onStored?: (stored: StoredItem) => void;
  /** No answer came, so the package may be there: looks, before anything is said about it. */
  onLost?: (signal: AbortSignal) => Promise<void>;
}

export type PackageRun = PackageUse & UploadRun<PackageDone> & { send: SendPackage };

type Show = (stage: Stage) => void;

const isLost = (code: string): boolean => code === 'unreachable' || code === 'unexpected';

/** Sends the file to its place. Null: it is there now. */
async function sendTo(run: PackageRun, what: PackageToSend, show: Show): Promise<string[] | null> {
  const { has, into, send, signal } = run;
  const progress = follow(run, show);
  progress.onSent(0);
  const end = await send(what, progress.onSent, signal);
  progress.stop();
  if (end.ok) {
    if (end.stored && !signal.aborted) {
      run.onStored?.(end.stored);
    }
    const lessons = end.stored && lessonsOf(end.stored);
    show({ kind: 'done', added: end.added, lessons });
    return null;
  }
  const allSent = progress.allSent();
  if (allSent && isLost(end.code)) {
    await run.onLost?.(signal);
  }
  const changesType = has !== 'nothing' && has !== what.kind;
  return refusalTexts({ ...end, changesType, allSent, into });
}

/** Looks inside the file, sends it to the address of its kind, and says what came of it. */
export async function runPackage(run: PackageRun): Promise<void> {
  const { into, file, signal } = run;
  const { show, refuse } = teller(run);
  show({ kind: 'looking', fileName: file.name });
  const look = await lookAt(file);
  if (!look.ok) {
    refuse([lookText(look.problem)]);
    return;
  }
  if (into !== 'course') {
    show({ kind: 'saving', fileName: file.name });
  }
  const target = signal.aborted ? null : await run.target();
  if (!target || signal.aborted) {
    return;
  }
  const reasons = await sendTo(run, { ...target, kind: look.kind, file }, show);
  if (reasons) {
    refuse(reasons);
  }
}
