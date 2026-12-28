'use client';

import { IMPORT_CHANGED_SINCE } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import type { FileProblemProps } from './FileParts';
import { mayBeSaved, type Saved, type Saving } from './save-again';
import { bytesOf, FOR_GOOD, refusal, type Refused, type Send } from './send';

/** The file as it was when it was chosen, so what is saved is what was checked. */
interface Chosen {
  name: string;
  bytes: Blob;
}

export type FileStage<Check, Answer> =
  /** `again`: another file was asked for, so the focus has lost the button that did. */
  | { kind: 'choosing'; again?: true }
  | { kind: 'checking'; file: string }
  | { kind: 'checked'; file: string; check: Check }
  | { kind: 'saving'; check: Check }
  /** No answer came, so the same save is sent again. */
  | { kind: 'finding' }
  /** `lost`: an answer was lost first, so an earlier try may have done what this one found. */
  | { kind: 'done'; check: Check; answer: Answer; lost: boolean };

type Problem = Omit<FileProblemProps, 'again'> & { again: boolean };
interface Shown<Check, Answer> {
  stage: FileStage<Check, Answer>;
  problem: Problem | null;
}

/** What one kind of file does: how it is checked and saved, and what is said when it is not. */
export interface FileFlow<Check, Answer> {
  sendCheck: Send<Check>;
  canSave: (check: Check) => boolean;
  save: (
    bytes: Blob,
    check: Check,
    saving: Pick<Saving<Answer>, 'signal' | 'onLost'>,
  ) => Promise<Saved<Answer>>;
  words: {
    refusedFile: (file: string) => string;
    refusalText: (why: Refused) => string;
    unsureTitle: string;
    unsure: string;
  };
}

export interface FileRun<Check, Answer> extends Shown<Check, Answer> {
  choose: (file: File) => void;
  /** Checks the file that is held once more. */
  checkAgain: () => void;
  saveAll: () => void;
  startOver: () => void;
}

const START = { kind: 'choosing' } as const;
const at = <Check, Answer>(stage: FileStage<Check, Answer>): Shown<Check, Answer> => ({
  stage,
  problem: null,
});

/** What is said when a file was not checked or saved, or when nobody can tell. */
function problemsOf<Check, Answer>({ words }: FileFlow<Check, Answer>) {
  const refused = (file: string, why: Refused): Shown<Check, Answer> => ({
    stage: START,
    problem: {
      title: words.refusedFile(file),
      text: words.refusalText(why),
      again: !FOR_GOOD.has(why.code),
    },
  });
  // "Nothing was saved" is about the last try only, and the first one may have been.
  const saysNothing = (why: Refused): boolean =>
    mayBeSaved(why) || why.problems.includes(IMPORT_CHANGED_SINCE);
  // A new check can lead to a second save, so where to look is said first.
  const unsureOf = (why: Refused): Shown<Check, Answer> => ({
    stage: START,
    problem: {
      title: words.unsureTitle,
      text: saysNothing(why) ? words.unsure : `${words.refusalText(why)} ${words.unsure}`,
      again: true,
    },
  });
  return { refused, unsureOf };
}

type Show<Check, Answer> = (shown: Shown<Check, Answer>) => void;

/** Holds the file and checks it. A newer check, or leaving the page, ends an older one. */
function useCheck<Check, Answer>(flow: FileFlow<Check, Answer>, show: Show<Check, Answer>) {
  const held = useRef<Chosen | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const { refused } = problemsOf(flow);

  // A file with nothing in it is not sent.
  const look = async ({ name, bytes }: Chosen, signal: AbortSignal) => {
    const end =
      bytes.size === 0
        ? refusal('validation_failed', ['file.empty'])
        : await flow.sendCheck(bytes, signal);
    return end.ok
      ? at<Check, Answer>({ kind: 'checked', file: name, check: end.answer })
      : refused(name, end);
  };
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
function useSave<Check, Answer>(flow: FileFlow<Check, Answer>, show: Show<Check, Answer>) {
  // Stops a second click that lands before the page shows the first one.
  const busy = useRef(false);
  const page = useRef<AbortController | null>(null);
  useEffect(() => () => page.current?.abort(), []);
  const { refused, unsureOf } = problemsOf(flow);

  return async ({ name, bytes }: Chosen, check: Check): Promise<void> => {
    if (!flow.canSave(check) || busy.current) {
      return;
    }
    busy.current = true;
    const { signal } = (page.current = new AbortController());
    let lost = false;
    show(at({ kind: 'saving', check }));
    const onLost = (): void => {
      lost = true;
      show(at({ kind: 'finding' }));
    };
    const { end, unsure } = await flow.save(bytes, check, { signal, onLost });
    busy.current = false;
    if (end.ok) {
      show(at({ kind: 'done', check, answer: end.answer, lost }));
    } else {
      show(unsure ? unsureOf(end) : refused(name, end));
    }
  };
}

/** One file from choosing it to its result. */
export function useFileRun<Check, Answer>(flow: FileFlow<Check, Answer>): FileRun<Check, Answer> {
  const [shown, show] = useState<Shown<Check, Answer>>(at(START));
  const { held, running, check } = useCheck(flow, show);
  const saveFile = useSave(flow, show);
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
      show(at({ ...START, again: true }));
    },
  };
}
