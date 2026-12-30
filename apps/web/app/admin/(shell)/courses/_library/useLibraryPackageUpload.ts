'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { pageLms } from '../../../../_lms/page-lms';
import { newId } from '../../../../_ui/new-id';
import { libraryRefusalTexts } from '../_package/refusals';
import { runLibraryPackage, type LibraryPackageState } from './library-package-upload';

const CHOOSING: LibraryPackageState = { stage: { kind: 'choosing' }, refused: null };

interface Choice {
  file: File;
  company: string;
  key: string;
}

interface Attempt extends Choice {
  controller: AbortController;
  sent: boolean;
  uncertain: boolean;
}

type ActiveAttempt = RefObject<Attempt | null>;
type ShowState = (state: LibraryPackageState, company: string | null) => void;

function abandon(active: ActiveAttempt, show: ShowState): void {
  active.current?.controller.abort();
  active.current = null;
  show(CHOOSING, pageLms());
}

function startAttempt(
  active: ActiveAttempt,
  choice: Choice,
  show: ShowState,
  recovering = false,
): void {
  active.current?.controller.abort();
  const run: Attempt = {
    ...choice,
    controller: new AbortController(),
    // A retry already has an unresolved send, even during ZIP inspection.
    sent: recovering,
    uncertain: false,
  };
  active.current = run;
  const companyIsCurrent = () => pageLms() === run.company;
  const onChange = (next: LibraryPackageState) => {
    if (active.current !== run) {
      return;
    }
    if (!companyIsCurrent()) {
      abandon(active, show);
      return;
    }
    run.uncertain = next.stage.kind === 'uncertain';
    run.sent &&= next.stage.kind !== 'done' && next.stage.kind !== 'choosing';
    show(next, run.company);
  };
  void runLibraryPackage({
    file: run.file,
    key: run.key,
    signal: run.controller.signal,
    now: Date.now,
    onChange,
    companyIsCurrent,
    recovering,
    started: () => {
      run.sent = true;
    },
  });
}

function controls(active: ActiveAttempt, show: ShowState) {
  const forget = () => abandon(active, show);
  const choose = (file: File) => {
    const company = pageLms();
    if (company === null) {
      forget();
      show(
        {
          ...CHOOSING,
          refused: { fileName: file.name, reasons: libraryRefusalTexts('company_changed', []) },
        },
        null,
      );
      return;
    }
    startAttempt(active, { file, company, key: newId() }, show);
  };

  const retry = () => {
    const run = active.current;
    if (!run?.uncertain) {
      return;
    }
    if (pageLms() !== run.company) {
      forget();
      return;
    }
    startAttempt(active, { file: run.file, company: run.company, key: run.key }, show, true);
  };

  const cancel = () => {
    const run = active.current;
    if (!run?.sent || pageLms() !== run.company) {
      forget();
      return;
    }
    run.controller.abort();
    run.uncertain = true;
    show({ stage: { kind: 'uncertain', fileName: run.file.name }, refused: null }, run.company);
  };
  return { choose, retry, cancel, forget };
}

/** Library-only upload lifecycle. Mount from Add to library once that API write is available. */
export function useLibraryPackageUpload() {
  const [snapshot, setSnapshot] = useState<{ state: LibraryPackageState; company: string | null }>({
    state: CHOOSING,
    company: null,
  });
  const active = useRef<Attempt | null>(null);
  useEffect(() => () => active.current?.controller.abort(), []);
  const state = snapshot.company === pageLms() ? snapshot.state : CHOOSING;
  return {
    ...state,
    ...controls(active, (next, company) => setSnapshot({ state: next, company })),
  };
}
