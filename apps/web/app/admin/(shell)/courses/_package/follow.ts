import type { Sent } from '../_upload/amounts';
import { createPace } from '../_upload/pace';
import { watchQuiet } from './quiet';

export type WorkingStage =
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
  | { kind: 'checking'; fileName: string };

/** An upload in one go. `Done` is what the page shows once it is over. */
export interface UploadState<Done> {
  stage: { kind: 'choosing' } | WorkingStage | Done;
  /** The file that was not added and why, until another is chosen. */
  refused: { fileName: string; reasons: string[]; title?: string } | null;
}

/** One file on its way, whatever is in it. */
export interface UploadRun<Done> {
  file: File;
  now: () => number;
  signal: AbortSignal;
  /** Hears every change, and nothing more once the run is stopped. */
  onChange: (state: UploadState<Done>) => void;
}

/** After this long without a byte, the time left is not known any more. */
const SPEED_KNOWN_S = 20;

/** What a run tells the page, for as long as somebody listens. */
export function teller<Done>({ file, signal, onChange }: UploadRun<Done>) {
  const tell = (state: UploadState<Done>) => {
    if (!signal.aborted) {
      onChange(state);
    }
  };
  return {
    show: (stage: UploadState<Done>['stage']) => tell({ stage, refused: null }),
    /** `title`: for when it is not even clear that the file was not added. */
    refuse: (reasons: string[], title?: string) =>
      tell({ stage: { kind: 'choosing' }, refused: { fileName: file.name, reasons, title } }),
  };
}

/** Turns bytes sent into what the page shows. */
export function follow(
  { file, now }: Pick<UploadRun<unknown>, 'file' | 'now'>,
  show: (stage: WorkingStage) => void,
) {
  const pace = createPace();
  const { name: fileName, size: totalBytes } = file;
  let sentBytes = 0;
  const allSent = () => sentBytes >= totalBytes;
  const tell = (secondsLeft: number | null, isStalled: boolean) =>
    show({ kind: 'sending', fileName, sent: { sentBytes, totalBytes }, secondsLeft, isStalled });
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
      show({ kind: 'checking', fileName });
      return;
    }
    quiet.moved();
    tell(pace.secondsLeft(now(), sentBytes, totalBytes), false);
  };
  return { onSent, allSent, stop: quiet.stop };
}
