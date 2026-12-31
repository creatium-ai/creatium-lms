'use client';

import { useRouter } from 'next/navigation';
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

const SIGNED_OUT = 401;
const FORBIDDEN = 403;
const TOO_LARGE = 413;
const TOO_MANY_REQUESTS = 429;

interface Wanted {
  href: string;
  name: () => string;
  /** With it, any other kind of answer is no file. */
  type?: string;
}

const isKind = (answer: Response, type?: string): boolean =>
  type === undefined ||
  (!answer.redirected && answer.headers.get('content-type')?.split(';')[0] === type);

/** The status of an answer that is no file; 0 when there was none. */
async function download({ href, name, type }: Wanted): Promise<number | null> {
  try {
    const answer = await fetch(href);
    if (!answer.ok) {
      return answer.status;
    }
    if (!isKind(answer, type)) {
      return 0;
    }
    saveFile(await answer.blob(), name());
    return null;
  } catch {
    return 0;
  }
}

export interface Download {
  busy: boolean;
  failed: boolean;
  message: string;
  run: () => void;
}

function messageOf(status: number | null): string {
  switch (status) {
    case null:
      return 'Download started.';
    case SIGNED_OUT:
      return 'Your sign-in has changed. Reloading.';
    case FORBIDDEN:
      return 'You no longer have permission to do this.';
    case TOO_LARGE:
      return 'There is too much data for one file. Ask whoever runs this LMS for a copy.';
    case TOO_MANY_REQUESTS:
      return 'Too many downloads. Try again in a few minutes.';
    default:
      return 'The file could not be made. Try again in a moment.';
  }
}

/** One person's data as a file. Fetched, not linked to, so a refusal can be said on the page. */
export function useDataDownload(
  href: string,
  { name = () => datedName('personal-data', 'zip'), type }: Partial<Omit<Wanted, 'href'>> = {},
): Download {
  const router = useRouter();
  const running = useRef(false);
  const [state, setState] = useState({ busy: false, failed: false, message: '' });
  const run = async (): Promise<void> => {
    // A second click can arrive before the button shows it is busy.
    if (running.current) {
      return;
    }
    running.current = true;
    setState({ busy: true, failed: false, message: 'Preparing…' });
    const status = await download({ href, name, type });
    running.current = false;
    setState({ busy: false, failed: status !== null, message: messageOf(status) });
    if (status === SIGNED_OUT) {
      router.refresh();
    }
  };
  return { ...state, run: () => void run() };
}
