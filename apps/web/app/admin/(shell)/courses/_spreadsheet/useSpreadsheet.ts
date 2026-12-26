'use client';

import type { SpreadsheetCheckResponse } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import type { FileProblemProps } from '../../people/_import/FileParts';
import { bytesOf, FOR_GOOD, refusal, type Refused } from '../../people/_import/send';
import * as C from '../_copy/spreadsheet';
import { mayBeSaved, save } from './save';
import { sendCheck } from './send';

/** The file as it was when it was chosen, so what is saved is what was checked. */
interface Chosen {
  name: string;
  bytes: Blob;
}

export type SpreadsheetStage =
  | { kind: 'choosing' }
  | { kind: 'checking'; file: string }
  | { kind: 'checked'; file: string; check: SpreadsheetCheckResponse }
  | { kind: 'saving'; courses: number }
  /** No answer came, so the same import is sent again. */
  | { kind: 'finding' }
  | { kind: 'done'; courses: number };

type Problem = Omit<FileProblemProps, 'again'> & { again: boolean };
interface Shown {
  stage: SpreadsheetStage;
  problem: Problem | null;
}
type Show = (shown: Shown) => void;

export interface SpreadsheetRun extends Shown {
  choose: (file: File) => void;
  /** Checks the file that is held once more. */
  checkAgain: () => void;
  saveAll: () => void;
  startOver: () => void;
}

const START: SpreadsheetStage = { kind: 'choosing' };
const at = (stage: SpreadsheetStage): Shown => ({ stage, problem: null });
const refused = (file: string, why: Refused): Shown => ({
  stage: START,
  problem: {
    title: C.refusedFile(file),
    text: C.refusalText(why),
    again: !FOR_GOOD.has(why.code),
  },
});
/** Another check would make a second set of drafts, so the way to the courses is said first. */
const unsureOf = (why: Refused): Shown => ({
  stage: START,
  problem: {
    title: C.UNSURE_TITLE,
    text: mayBeSaved(why) ? C.UNSURE : `${C.refusalText(why)} ${C.UNSURE}`,
    again: true,
  },
});

/** What the file would make. A file with nothing in it is not sent. */
async function look({ name, bytes }: Chosen, signal: AbortSignal): Promise<Shown> {
  const end =
    bytes.size === 0
      ? refusal('validation_failed', ['file.empty'])
      : await sendCheck(bytes, signal);
  return end.ok ? at({ kind: 'checked', file: name, check: end.answer }) : refused(name, end);
}

/** Holds the file and checks it. A newer check, or leaving the page, ends an older one. */
function useCheck(show: Show) {
  const held = useRef<Chosen | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const check = async (name: string, read: () => Promise<Blob | null>): Promise<void> => {
    running.current?.abort();
    const { signal } = (running.current = new AbortController());
    show(at({ kind: 'checking', file: name }));
    const bytes = await read();
    if (signal.aborted) {
      return;
    }
    held.current = bytes && { name, bytes };
    const shown = held.current
      ? await look(held.current, signal)
      : refused(name, refusal('file_unreadable'));
    if (!signal.aborted) {
      show(shown);
    }
  };
  return { held, running, check };
}

/** Saves the file that is held, and shows how that ended. One at a time. */
function useSave(show: Show) {
  // Stops a second click that lands before the page shows the first one.
  const busy = useRef(false);
  const page = useRef<AbortController | null>(null);
  useEffect(() => () => page.current?.abort(), []);

  return async ({ name, bytes }: Chosen, check: SpreadsheetCheckResponse): Promise<void> => {
    if (!check.checked || busy.current) {
      return;
    }
    busy.current = true;
    const { signal } = (page.current = new AbortController());
    show(at({ kind: 'saving', courses: check.courses.length }));
    const onLost = () => show(at({ kind: 'finding' }));
    const { end, unsure } = await save({ bytes, checked: check.checked, signal, onLost });
    busy.current = false;
    if (end.ok) {
      show(at({ kind: 'done', courses: end.answer.courses }));
    } else {
      show(unsure ? unsureOf(end) : refused(name, end));
    }
  };
}

/** One file from choosing it to its result. */
export function useSpreadsheet(): SpreadsheetRun {
  const [shown, show] = useState<Shown>(at(START));
  const { held, running, check } = useCheck(show);
  const saveFile = useSave(show);
  const { stage } = shown;
  return {
    ...shown,
    choose: (file) => void check(file.name, () => bytesOf(file)),
    checkAgain: () => {
      if (held.current) {
        const { name, bytes } = held.current;
        void check(name, () => Promise.resolve(bytes));
      }
    },
    saveAll: () => {
      if (stage.kind === 'checked' && held.current) {
        void saveFile(held.current, stage.check);
      }
    },
    startOver: () => {
      running.current?.abort();
      held.current = null;
      show(at(START));
    },
  };
}
