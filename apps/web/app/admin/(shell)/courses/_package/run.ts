import type { ShownKind } from '../../../../_api/course-shape';
import type { PackageKind } from '../../../../_api/package-kind';
import { createPace } from '../_upload/pace';
import type { Sent } from '../_upload/amounts';
import { lookAt } from './look';
import { lessonsOf, type AddedLessons } from './lessons';
import { watchQuiet } from './quiet';
import { lookText, ONLY_SCORM, refusalTexts } from './refusals';
import type {
  AddedPackage,
  PackageTarget,
  PackageToSend,
  SendEnd,
  SendPackage,
  StoredItem,
} from './send';

export type Stage =
  | { kind: 'choosing' }
  | { kind: 'looking'; fileName: string }
  /** What was typed is saved first, so that there is a place to send it to. */
  | { kind: 'saving'; fileName: string }
  | {
      kind: 'sending';
      fileName: string;
      sent: Sent;
      secondsLeft: number | null;
      /** Nothing has left for so long that the connection may be gone. */
      isStalled: boolean;
    }
  | { kind: 'checking'; fileName: string }
  | { kind: 'done'; added: AddedPackage; lessons?: AddedLessons };

export interface PackageState {
  stage: Stage;
  /** The file that was not added and why, until another is chosen. */
  refused: { fileName: string; reasons: string[] } | null;
}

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
}

export interface PackageRun extends PackageUse {
  file: File;
  send: SendPackage;
  now: () => number;
  signal: AbortSignal;
  /** Hears every change, and nothing more once the run is stopped. */
  onChange: (state: PackageState) => void;
}

/** After this long without a byte, the time left is not known any more. */
const SPEED_KNOWN_S = 20;

type Show = (state: PackageState) => void;
const at = (stage: Stage): PackageState => ({ stage, refused: null });

/** Turns bytes sent into what the page shows. */
function follow({ file, now }: PackageRun, show: Show) {
  const pace = createPace();
  const { name: fileName, size: totalBytes } = file;
  let sentBytes = 0;
  const allSent = () => sentBytes >= totalBytes;
  const tell = (secondsLeft: number | null, isStalled: boolean) =>
    show(
      at({ kind: 'sending', fileName, sent: { sentBytes, totalBytes }, secondsLeft, isStalled }),
    );
  const quiet = watchQuiet(({ seconds, isStalled }) => {
    // The speed of before says nothing about how long the rest takes now.
    if (seconds >= SPEED_KNOWN_S) {
      tell(null, isStalled);
    }
  });
  const onSent = (bytes: number): void => {
    sentBytes = bytes;
    if (allSent()) {
      // What the LMS does with it now takes as long as it takes.
      quiet.stop();
      show(at({ kind: 'checking', fileName }));
      return;
    }
    quiet.moved();
    tell(pace.secondsLeft(now(), sentBytes, totalBytes), false);
  };
  return { onSent, allSent, stop: quiet.stop };
}

/** The path the API names when the package is not the one that was seen. */
const REPLACED = 'package';
type NotAdded = Extract<SendEnd, { ok: false }>;
const isLost = (code: string): boolean => code === 'unreachable' || code === 'unexpected';

/** The page around the upload hears what this says about the place, before anything is shown. */
async function tellPlace(run: PackageRun, end: NotAdded, allSent: boolean): Promise<void> {
  if (allSent && isLost(end.code)) {
    await run.onLost?.(run.signal);
  }
  if (end.problems.includes(REPLACED)) {
    run.onReplaced?.();
  }
}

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
    show(at({ kind: 'done', added: end.added, lessons }));
    return null;
  }
  const allSent = progress.allSent();
  await tellPlace(run, end, allSent);
  const changesType = has !== 'nothing' && has !== what.kind;
  return refusalTexts({ ...end, changesType, allSent, into });
}

/** Looks inside the file, sends it to the address of its kind, and says what came of it. */
export async function runPackage(run: PackageRun): Promise<void> {
  const { into, only, file, signal } = run;
  const show: Show = (state) => {
    if (!signal.aborted) {
      run.onChange(state);
    }
  };
  const refuse = (reasons: string[]) =>
    show({ stage: { kind: 'choosing' }, refused: { fileName: file.name, reasons } });

  show(at({ kind: 'looking', fileName: file.name }));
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
    show(at({ kind: 'saving', fileName: file.name }));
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
