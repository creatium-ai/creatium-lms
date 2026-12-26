'use client';

import { useState } from 'react';
import { datedName, saveFile } from '../../../../../_ui/useDownload';
import type { ExportProblem } from '../_copy/screen';
import { exportHref, type AuditState } from '../_state/address';

const TOO_BROAD = 400;
const REFUSED: readonly number[] = [401, 403];
function problemOf(status: number): ExportProblem {
  if (status === TOO_BROAD) {
    return 'too_broad';
  }
  return REFUSED.includes(status) ? 'refused' : 'failed';
}

async function download(href: string): Promise<ExportProblem | null> {
  try {
    const answer = await fetch(href);
    if (!answer.ok) {
      return problemOf(answer.status);
    }
    saveFile(await answer.blob(), datedName('audit-log', 'csv'));
    return null;
  } catch {
    return 'failed';
  }
}

export interface CsvExport {
  busy: boolean;
  problem: ExportProblem | null;
  run: () => void;
}

/** Saves what the filters leave as one file. Fetched, not linked to, so a refusal can be said. */
export function useCsvExport(state: AuditState): CsvExport {
  const [busy, setBusy] = useState(false);
  // Kept with what was asked, so it goes away once the filters are others.
  const [failed, setFailed] = useState<{ href: string; problem: ExportProblem } | null>(null);
  const href = exportHref(state);
  const run = async (): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const problem = await download(href);
    setFailed(problem && { href, problem });
    setBusy(false);
  };
  return { busy, problem: failed?.href === href ? failed.problem : null, run: () => void run() };
}
