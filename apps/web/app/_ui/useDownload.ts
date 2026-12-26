'use client';

import { useRef, useState } from 'react';

// Some browsers read the file a moment after the click that saves it.
const KEEP_MS = 10_000;

const pad = (n: number): string => String(n).padStart(2, '0');

/** `audit-log-2026-12-26.csv`: the day is the reader's own. */
export const datedName = (name: string, ending: string, day = new Date()): string =>
  `${name}-${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}.${ending}`;

/** Saves a file the page already holds. */
export function saveFile(file: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), KEEP_MS);
}

const TOO_MANY_REQUESTS = 429;

/** The status of an answer that is no file; 0 when there was none. */
async function download(href: string, name: () => string): Promise<number | null> {
  try {
    const answer = await fetch(href);
    if (!answer.ok) {
      return answer.status;
    }
    saveFile(await answer.blob(), name());
    return null;
  } catch {
    return 0;
  }
}

export interface Download {
  busy: boolean;
  /** What to say when there is no file. */
  problem: string | null;
  run: () => void;
}

const FAILED = 'The file could not be made. Try again in a moment.';
const TOO_MANY = 'Too many downloads. Try again in a few minutes.';

/** One person's data as a file. Fetched, not linked to, so a refusal can be said on the page. */
export function useDataDownload(href: string): Download {
  const running = useRef(false);
  const [state, setState] = useState<{ busy: boolean; problem: string | null }>({
    busy: false,
    problem: null,
  });
  const run = async (): Promise<void> => {
    // Each one counts, and is in the audit log: a second click does not ask again.
    if (running.current) {
      return;
    }
    running.current = true;
    setState({ busy: true, problem: null });
    const status = await download(href, () => datedName('personal-data', 'zip'));
    running.current = false;
    const problem = status === TOO_MANY_REQUESTS ? TOO_MANY : FAILED;
    setState({ busy: false, problem: status === null ? null : problem });
  };
  return { ...state, run: () => void run() };
}
