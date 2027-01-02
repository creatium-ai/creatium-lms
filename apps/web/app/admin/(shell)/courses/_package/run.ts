import type { ShownKind } from '../../../../_api/course-shape';
import type { PackageKind } from '../../../../_api/package-kind';
import { follow, teller, type UploadRun, type UploadState } from './follow';
import { lookAt } from './look';
import { lessonsOf, type AddedLessons } from './lessons';
import { PACKAGE_COPY } from './package-copy';
import { lookText, ONLY_SCORM, publishedMeanwhile, refusalTexts } from './refusals';
import type {
  AddedPackage,
  PackageTarget,
  PackageToSend,
  SendEnd,
  SendPackage,
  StoredItem,
} from './send';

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
  /** Left out, it can be of either kind. */
  only?: PackageKind;
  /** Where it goes, once the file is known to be a package. Null: there is no such place now. */
  target: () => Promise<PackageTarget | null>;
  /** Hears what a course is made of with the package in it. */
  onStored?: (stored: StoredItem) => void;
  /** No answer came, so the package may be there: looks, before anything is said about it. */
  onLost?: (signal: AbortSignal) => Promise<void>;
  /** Someone else changed the package there since the one that was shown. */
  onReplaced?: () => void;
  onPublished?: () => void;
}

export type PackageRun = PackageUse & UploadRun<PackageDone> & { send: SendPackage };

type Show = (stage: Stage) => void;

/** The path the API names when the package is not the one that was seen. */
const REPLACED = 'package';
type NotAdded = Extract<SendEnd, { ok: false }>;
/** Whether no clear answer came. */
export const isLost = (code: string): boolean => code === 'unreachable' || code === 'unexpected';

/** The page around the upload hears what this says about the place, before anything is shown. */
async function tellPlace(run: PackageRun, end: NotAdded, needsRead: boolean): Promise<void> {
  if (needsRead && !run.signal.aborted) {
    if (publishedMeanwhile(run.into, end)) {
      run.onPublished?.();
    }
    await run.onLost?.(run.signal);
  }
  if (end.problems.includes(REPLACED)) {
    run.onReplaced?.();
  }
}

interface PackageRefusal {
  reasons: string[];
  title?: string;
  requiresReview: boolean;
}

async function refusedAt(run: PackageRun, what: PackageToSend, end: NotAdded, allSent: boolean) {
  const lost = isLost(end.code);
  const requiresReview =
    publishedMeanwhile(run.into, end) ||
    (run.into === 'module' && (lost || end.code === 'modules_changed'));
  await tellPlace(run, end, requiresReview || (allSent && lost));
  const changesType = run.has !== 'nothing' && run.has !== what.kind;
  const reasons = refusalTexts({
    ...end,
    changesType,
    allSent,
    into: run.into,
  });
  return {
    reasons,
    title: requiresReview && lost ? PACKAGE_COPY.unconfirmed : undefined,
    requiresReview,
  };
}

/** Sends the file to its place. Null: it is there now. */
async function sendTo(
  run: PackageRun,
  what: PackageToSend,
  show: Show,
): Promise<PackageRefusal | null> {
  const { send, signal } = run;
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
  return refusedAt(run, what, end, progress.allSent());
}

/** Looks inside the file, sends it to the address of its kind, and says what came of it. */
export async function runPackage(run: PackageRun): Promise<void> {
  const { into, only, file, signal } = run;
  const { show, refuse } = teller(run);
  show({ kind: 'looking', fileName: file.name });
  const look = await lookAt(file);
  if (!look.ok) {
    refuse([lookText(look.problem)]);
    return;
  }
  if (only && look.kind !== only) {
    refuse([ONLY_SCORM]);
    return;
  }
  if (into !== 'course') {
    show({ kind: 'saving', fileName: file.name });
  }
  const target = signal.aborted ? null : await run.target();
  if (!target || signal.aborted) {
    return;
  }
  const refused = await sendTo(run, { ...target, kind: look.kind, file }, show);
  if (refused) {
    refuse(refused.reasons, refused.title, refused.requiresReview || undefined);
  }
}
