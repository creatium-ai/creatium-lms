import { pageLms } from '../../../../_lms/page-lms';
import { sameUploadFile } from '../_file/keys';
import type { LibraryPackageState } from './library-package-upload';

export const CHOOSING: LibraryPackageState = { stage: { kind: 'choosing' }, refused: null };

export interface Choice {
  file: File;
  company: string;
  key: string;
}

interface Earlier extends Choice {
  blocked?: string[];
}

export interface Attempt extends Choice {
  controller: AbortController;
  sent: boolean;
  /** The same file went before under this key, and may be in the library. */
  recovering: boolean;
  stage: LibraryPackageState['stage']['kind'];
}

export interface UploadSession {
  company: string | null;
  active: Attempt | null;
  comparing: AbortController | null;
  earlier: Map<string, Earlier>;
}

export type ShowState = (state: LibraryPackageState, company: string | null) => void;

export const uploadSession = (): UploadSession => ({
  company: null,
  active: null,
  comparing: null,
  earlier: new Map(),
});

export function stopWork(session: UploadSession): void {
  session.comparing?.abort();
  session.active?.controller.abort();
  session.comparing = null;
  session.active = null;
}

/** Another file is asked for. What may be there already keeps its key, should it be chosen again. */
export function chooseAnother(session: UploadSession, show: ShowState): void {
  stopWork(session);
  leaveCompany(session, show);
}

export function clearSession(session: UploadSession): void {
  stopWork(session);
  session.earlier.clear();
}

export function scopeTo(session: UploadSession, company: string | null): void {
  if (session.company !== company) {
    clearSession(session);
    session.company = company;
  }
}

export function leaveCompany(session: UploadSession, show: ShowState): void {
  scopeTo(session, pageLms());
  show(CHOOSING, session.company);
}

export async function previousChoice(
  session: UploadSession,
  file: File,
  signal: AbortSignal,
): Promise<Earlier | undefined> {
  for (const choice of session.earlier.values()) {
    signal.throwIfAborted();
    if (await sameUploadFile(choice.file, file, signal)) {
      return choice;
    }
  }
  return undefined;
}
