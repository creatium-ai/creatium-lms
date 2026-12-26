'use client';

import { useState } from 'react';
import { datedName, saveFile } from '../../_ui/useDownload';

/** Why there is no file. The page says it in its own words. */
export type FileProblem = 'too_broad' | 'refused' | 'failed';

const TOO_BROAD = 400;
const REFUSED: readonly number[] = [401, 403];

function problemOf(status: number): FileProblem {
  if (status === TOO_BROAD) {
    return 'too_broad';
  }
  return REFUSED.includes(status) ? 'refused' : 'failed';
}

async function download(href: string, name: string): Promise<FileProblem | null> {
  try {
    const answer = await fetch(href);
    if (!answer.ok) {
      return problemOf(answer.status);
    }
    saveFile(await answer.blob(), datedName(name, 'csv'));
    return null;
  } catch {
    return 'failed';
  }
}

export interface FileExport {
  busy: boolean;
  problem: FileProblem | null;
  run: () => void;
}

/**
 * Saves what an address gives as a CSV file with this name and today's date. Fetched, not linked
 * to, so a refusal can be said.
 */
export function useFileExport(href: string, name: string): FileExport {
  const [busy, setBusy] = useState(false);
  // Kept with what was asked, so it goes away once the filters are others.
  const [failed, setFailed] = useState<{ href: string; problem: FileProblem } | null>(null);
  const run = async (): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const problem = await download(href, name);
    setFailed(problem && { href, problem });
    setBusy(false);
  };
  return { busy, problem: failed?.href === href ? failed.problem : null, run: () => void run() };
}
