import { UploadedLibraryPackage } from '@open-lms/contracts';
import { follow, teller, type UploadRun, type UploadState } from '../_package/follow';
import { lookAt } from '../_package/look';
import { PACKAGE_COPY } from '../_package/package-copy';
import { refusalOf, type NotStored } from '../_package/refusal-of';
import { libraryRefusalTexts, lookText } from '../_package/refusals';
import { putFile, type PutEnd } from '../_upload/put-file';

type Uncertain = { kind: 'uncertain'; fileName: string };
type Done = { kind: 'done'; item: UploadedLibraryPackage };
export type LibraryPackageState = UploadState<Done | Uncertain>;

interface LibraryPackageRun extends UploadRun<Done | Uncertain> {
  key: string;
  companyIsCurrent: () => boolean;
  started: () => void;
  /** A definite result ends the key. A permission or company refusal pauses it. */
  finished: (blocked?: string[]) => void;
  /** A previous send of this same key may already be stored. */
  recovering: boolean;
}

/** Over a file that an earlier try may have added after all. */
export const UNCONFIRMED = PACKAGE_COPY.unconfirmed;
const KNOWN_UNAVAILABLE = new Set([
  'auth_unavailable',
  'content_unavailable',
  'storage_unavailable',
]);
const CHECK_LIBRARY = 'The earlier upload may have finished.';
const STOPPED_RECOVERY = new Set([403, 404]);

function recoveryStopped(code: string, status: number): string[] | undefined {
  if (status === 401 || code === 'unauthenticated') {
    return [`${CHECK_LIBRARY} Check the library after signing in.`];
  }
  if (code === 'company_changed') {
    return [`${CHECK_LIBRARY} Check the library when you return to that LMS.`];
  }
  if (STOPPED_RECOVERY.has(status)) {
    return [`${CHECK_LIBRARY} Check the library or ask an admin before uploading again.`];
  }
  return undefined;
}

const RECOVERY_COPY = new Map([
  ['auth_unavailable', 'Your sign-in could not be checked just now. Try again in a minute.'],
  ['storage_unavailable', 'Storage is unavailable right now. Try again in a moment.'],
]);

function showRefusal(run: LibraryPackageRun, { code, problems, limit }: NotStored, status: number) {
  const reasons = libraryRefusalTexts(code, problems, limit);
  const fileRefused = status === 413 || (status === 422 && code === 'package_refused');
  if (!run.recovering || fileRefused) {
    run.finished();
    teller(run).refuse(reasons);
    return;
  }
  const blocked = recoveryStopped(code, status);
  if (blocked) {
    run.finished(blocked);
    teller(run).refuse(blocked, UNCONFIRMED);
    return;
  }
  showUncertain(run, [`${CHECK_LIBRARY} ${RECOVERY_COPY.get(code) ?? reasons.join(' ')}`]);
}

function showUncertain(run: LibraryPackageRun, reasons: string[]) {
  if (!run.signal.aborted) {
    const fileName = run.file.name;
    run.onChange({ stage: { kind: 'uncertain', fileName }, refused: { fileName, reasons } });
  }
}

// A local read failure says nothing about an earlier send of the same file and key.
function showReadFailure(run: LibraryPackageRun, reasons: string[]) {
  if (run.recovering) {
    showUncertain(run, reasons);
    return;
  }
  run.finished();
  teller(run).refuse(reasons);
}

function showAnswer(run: LibraryPackageRun, kind: UploadedLibraryPackage['kind'], end: PutEnd) {
  const { show } = teller(run);
  if (end.kind === 'file_unreadable') {
    showReadFailure(run, libraryRefusalTexts('file_unreadable', []));
    return;
  }
  if (end.kind === 'answered' && end.good) {
    const item = UploadedLibraryPackage.safeParse(end.json);
    if (item.success && item.data.kind === kind) {
      run.finished();
      show({ kind: 'done', item: item.data });
      return;
    }
  } else if (end.kind === 'answered') {
    const refusal = refusalOf(end);
    if (run.recovering || end.status < 500 || KNOWN_UNAVAILABLE.has(refusal.code)) {
      showRefusal(run, refusal, end.status);
      return;
    }
  }
  show({ kind: 'uncertain', fileName: run.file.name });
}

async function sendLibraryZip(run: LibraryPackageRun, kind: UploadedLibraryPackage['kind']) {
  const { file, key, signal } = run;
  const { show } = teller(run);
  const { onSent, stop } = follow(run, show);
  const url = `/admin-api/library/package/${kind}?${new URLSearchParams({ key })}`;
  const progress = (bytes: number) => {
    if (!signal.aborted) {
      onSent(bytes);
    }
  };
  run.started();
  signal.addEventListener('abort', stop, { once: true });
  try {
    const end = await putFile(
      { url, type: 'application/zip', bytes: file, method: 'POST' },
      progress,
      signal,
    );
    showAnswer(run, kind, end);
  } catch {
    show({ kind: 'uncertain', fileName: file.name });
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}

/** Inspect before sending, so even a company change during ZIP inspection cannot move a file. */
export async function runLibraryPackage(run: LibraryPackageRun): Promise<void> {
  const { file, signal, companyIsCurrent } = run;
  const { show, refuse } = teller(run);
  show({ kind: 'looking', fileName: file.name });
  const look = await lookAt(file);
  if (signal.aborted) {
    return;
  }
  if (!look.ok) {
    if (run.recovering || look.problem === 'unreadable') {
      showReadFailure(run, [lookText(look.problem)]);
    } else {
      refuse([lookText(look.problem)]);
    }
    return;
  }
  if (!companyIsCurrent()) {
    refuse(libraryRefusalTexts('company_changed', []));
    return;
  }
  await sendLibraryZip(run, look.kind);
}
