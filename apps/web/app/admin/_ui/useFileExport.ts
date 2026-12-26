'use client';

import { useState } from 'react';
import { datedName, saveFile } from '../../_ui/useDownload';

/** Why there is no file. The page says it in its own words. */
export type FileProblem = 'too_broad' | 'refused' | 'gone' | 'failed';

const TOO_BROAD = 400;
const REFUSED: readonly number[] = [401, 403];
const GONE = 404;

function problemOf(status: number): FileProblem {
  if (status === TOO_BROAD) {
    return 'too_broad';
  }
  if (REFUSED.includes(status)) {
    return 'refused';
  }
  return status === GONE ? 'gone' : 'failed';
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

export interface FileSaver {
  busy: boolean;
  /** Why the last file could not be made. Its address says whether that still matters. */
  failed: { href: string; problem: FileProblem } | null;
  save: (href: string, name: string) => Promise<void>;
}

/**
 * Saves what an address gives as a CSV file with a name and today's date. Fetched, not linked to,
 * so a refusal can be said.
 */
export function useFileSaver(): FileSaver {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<FileSaver['failed']>(null);
  const saveFrom = async (href: string, name: string): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const problem = await download(href, name);
    setFailed(problem && { href, problem });
    setBusy(false);
  };
  return { busy, failed, save: saveFrom };
}

export interface FileExport {
  busy: boolean;
  problem: FileProblem | null;
  run: () => void;
}

/** One file, by its address. Why it failed goes away once the filters are others. */
export function useFileExport(href: string, name: string): FileExport {
  const { busy, failed, save: saveFrom } = useFileSaver();
  return {
    busy,
    problem: failed?.href === href ? failed.problem : null,
    run: () => void saveFrom(href, name),
  };
}
