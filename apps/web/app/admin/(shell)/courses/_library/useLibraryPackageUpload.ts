'use client';

import { useEffect, useRef, useState } from 'react';
import { pageLms } from '../../../../_lms/page-lms';
import { newId } from '../../../../_ui/new-id';
import { libraryRefusalTexts } from '../_package/refusals';
import { runLibraryPackage, UNCONFIRMED, type LibraryPackageState } from './library-package-upload';
import {
  chooseAnother,
  CHOOSING,
  clearSession,
  leaveCompany,
  previousChoice,
  stopWork,
  uploadSession,
  scopeTo,
  type Attempt,
  type Choice,
  type ShowState,
  type UploadSession,
} from './package-choices';

const CANNOT_COMPARE =
  'This file could not be compared with an earlier upload. Choose it again to check before uploading.';

function updateStage(
  session: UploadSession,
  run: Attempt,
  next: LibraryPackageState,
  show: ShowState,
): void {
  if (session.active !== run) {
    return;
  }
  if (pageLms() !== run.company) {
    leaveCompany(session, show);
    return;
  }
  run.stage = next.stage.kind;
  run.sent &&= run.stage !== 'done' && run.stage !== 'choosing';
  show(next, run.company);
}

function rememberSent(session: UploadSession, run: Attempt, choice: Choice): void {
  run.sent = true;
  session.earlier.set(run.key, choice);
}

function settleSent(
  session: UploadSession,
  run: Attempt,
  choice: Choice,
  blocked?: string[],
): void {
  if (session.active !== run || run.controller.signal.aborted || pageLms() !== run.company) {
    return;
  }
  if (blocked) {
    session.earlier.set(run.key, { ...choice, blocked });
  } else {
    session.earlier.delete(run.key);
  }
}

function startAttempt(
  session: UploadSession,
  choice: Choice,
  show: ShowState,
  recovering = false,
): void {
  stopWork(session);
  const run: Attempt = {
    ...choice,
    controller: new AbortController(),
    sent: recovering,
    recovering,
    stage: 'looking',
  };
  session.active = run;
  void runLibraryPackage({
    file: run.file,
    key: run.key,
    signal: run.controller.signal,
    now: Date.now,
    onChange: (next) => updateStage(session, run, next, show),
    companyIsCurrent: () => pageLms() === run.company,
    recovering,
    started: () => rememberSent(session, run, choice),
    finished: (blocked) => settleSent(session, run, choice, blocked),
  });
}

const choosing = (file: File, reasons: string[], title?: string): LibraryPackageState => ({
  ...CHOOSING,
  refused: { fileName: file.name, reasons, title },
});

function finishComparison(
  session: UploadSession,
  compare: AbortController,
  company: string,
  show: ShowState,
): boolean {
  if (compare.signal.aborted || session.comparing !== compare) {
    return false;
  }
  if (pageLms() !== company) {
    leaveCompany(session, show);
    return false;
  }
  session.comparing = null;
  return true;
}

async function chooseFile(session: UploadSession, file: File, show: ShowState): Promise<void> {
  const company = pageLms();
  scopeTo(session, company);
  stopWork(session);
  if (company === null) {
    show(choosing(file, libraryRefusalTexts('company_changed', [])), null);
    return;
  }
  const compare = new AbortController();
  session.comparing = compare;
  show({ stage: { kind: 'looking', fileName: file.name }, refused: null }, company);
  const old = await previousChoice(session, file, compare.signal).catch(() => null);
  if (!finishComparison(session, compare, company, show)) {
    return;
  }
  if (old === null || old?.blocked) {
    show(choosing(file, old?.blocked ?? [CANNOT_COMPARE], UNCONFIRMED), company);
    return;
  }
  startAttempt(session, { file, company, key: old?.key ?? newId() }, show, old !== undefined);
}

function controls(session: UploadSession, show: ShowState) {
  const forget = () => {
    clearSession(session);
    leaveCompany(session, show);
  };
  const retry = () => {
    const run = session.active;
    // One that stands still is offered again too.
    if (run?.stage !== 'uncertain' && run?.stage !== 'sending') {
      return;
    }
    if (pageLms() !== run.company) {
      leaveCompany(session, show);
      return;
    }
    const { file, company, key } = run;
    startAttempt(session, { file, company, key }, show, true);
  };
  const cancel = () => {
    const run = session.active;
    if (run?.stage === 'done') {
      return;
    }
    if (!run?.sent || pageLms() !== run.company) {
      stopWork(session);
      leaveCompany(session, show);
      return;
    }
    run.controller.abort();
    run.stage = 'uncertain';
    show({ stage: { kind: 'uncertain', fileName: run.file.name }, refused: null }, run.company);
  };
  const another = () => chooseAnother(session, show);
  const choose = (file: File) => void chooseFile(session, file, show);
  return { choose, another, retry, cancel, forget };
}

/** Library-only upload lifecycle. Mount from Add to library once that API write is available. */
export function useLibraryPackageUpload() {
  const [snapshot, setSnapshot] = useState<{ state: LibraryPackageState; company: string | null }>({
    state: CHOOSING,
    company: null,
  });
  const { current: session } = useRef(uploadSession());
  const company = pageLms();
  useEffect(() => scopeTo(session, company), [session, company]);
  useEffect(() => () => clearSession(session), [session]);
  const state = snapshot.company === company ? snapshot.state : CHOOSING;
  return {
    ...state,
    isSecondTry: session.active?.recovering === true,
    ...controls(session, (next, owner) => setSnapshot({ state: next, company: owner })),
  };
}
