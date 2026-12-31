import { follow as followBytes, type Moving } from '../_upload/follow';

export type WorkingStage =
  | { kind: 'looking'; fileName: string }
  /** What was typed is saved first, so that there is a place to send it to. */
  | { kind: 'saving'; fileName: string }
  | ({ kind: 'sending'; fileName: string } & Moving)
  | { kind: 'checking'; fileName: string };

/** An upload in one go. `Done` is what the page shows once it is over. */
export interface UploadState<Done> {
  stage: { kind: 'choosing' } | WorkingStage | Done;
  /** The file that was not added and why, until another is chosen. */
  refused: { fileName: string; reasons: string[]; title?: string; requiresReview?: boolean } | null;
}

/** One file on its way, whatever is in it. */
export interface UploadRun<Done> {
  file: File;
  now: () => number;
  signal: AbortSignal;
  /** Hears every change, and nothing more once the run is stopped. */
  onChange: (state: UploadState<Done>) => void;
}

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
    refuse: (reasons: string[], title?: string, requiresReview?: boolean) =>
      tell({
        stage: { kind: 'choosing' },
        refused: { fileName: file.name, reasons, title, requiresReview },
      }),
  };
}

/** Turns bytes sent into what the page shows. */
export function follow(
  { file, now }: Pick<UploadRun<unknown>, 'file' | 'now'>,
  show: (stage: WorkingStage) => void,
) {
  const { name: fileName, size: totalBytes } = file;
  return followBytes({
    totalBytes,
    now,
    onMove: (moving) => show({ kind: 'sending', fileName, ...moving }),
    onAllSent: () => show({ kind: 'checking', fileName }),
  });
}
