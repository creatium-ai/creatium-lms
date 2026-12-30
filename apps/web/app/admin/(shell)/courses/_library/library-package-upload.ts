import { UploadedLibraryPackage } from '@open-lms/contracts';
import { follow, teller, type UploadRun, type UploadState } from '../_package/follow';
import { lookAt } from '../_package/look';
import { refusalOf } from '../_package/refusal-of';
import { libraryRefusalTexts, lookText } from '../_package/refusals';
import { putFile, type PutEnd } from '../_upload/put-file';

type Uncertain = { kind: 'uncertain'; fileName: string };
type Done = { kind: 'done'; item: UploadedLibraryPackage };
export type LibraryPackageState = UploadState<Done | Uncertain>;

interface LibraryPackageRun extends UploadRun<Done | Uncertain> {
  key: string;
  companyIsCurrent: () => boolean;
  started: () => void;
}

const KNOWN_UNAVAILABLE = new Set([
  'auth_unavailable',
  'content_unavailable',
  'storage_unavailable',
]);

function showAnswer(run: LibraryPackageRun, kind: UploadedLibraryPackage['kind'], end: PutEnd) {
  const { show, refuse } = teller(run);
  if (end.kind === 'file_unreadable') {
    refuse(libraryRefusalTexts('file_unreadable', []));
    return;
  }
  if (end.kind === 'answered' && end.good) {
    const item = UploadedLibraryPackage.safeParse(end.json);
    if (item.success && item.data.kind === kind) {
      show({ kind: 'done', item: item.data });
      return;
    }
  } else if (end.kind === 'answered') {
    const { code, problems, limit } = refusalOf(end);
    if (end.status < 500 || KNOWN_UNAVAILABLE.has(code)) {
      refuse(libraryRefusalTexts(code, problems, limit));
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
    refuse([lookText(look.problem)]);
    return;
  }
  if (!companyIsCurrent()) {
    refuse(libraryRefusalTexts('company_changed', []));
    return;
  }
  await sendLibraryZip(run, look.kind);
}
