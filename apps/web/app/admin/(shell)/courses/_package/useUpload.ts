'use client';

import { useEffect, useRef, useState } from 'react';
import type { UploadRun, UploadState } from './follow';
import { PACKAGE_COPY as C } from './package-copy';

const START = { stage: { kind: 'choosing' }, refused: null } as const;

export type Upload<Done> = UploadState<Done> & {
  /** For a screen reader: what just happened, when nothing else on the page says it. */
  said: string;
  choose: (file: File) => void;
  /** Another file was chosen that is not sent, so why the last one was refused is over. */
  forget: () => void;
  /** Sends the same file again, from its start. */
  retry: () => void;
  cancel: () => void;
  /** From what was added back to choosing. */
  again: () => void;
};

/** One upload at a time. A file goes in one piece, so stopping means starting again. */
export function useUpload<Done>(begin: (run: UploadRun<Done>) => Promise<void>): Upload<Done> {
  const [state, setState] = useState<UploadState<Done>>(START);
  const [said, setSaid] = useState('');
  const current = useRef<AbortController | null>(null);
  const chosen = useRef<File | null>(null);
  // Leaving the page ends the sending.
  useEffect(() => () => current.current?.abort(), []);

  const choose = (file: File) => {
    current.current?.abort();
    const mine = new AbortController();
    current.current = mine;
    chosen.current = file;
    setSaid('');
    void begin({ file, now: () => Date.now(), signal: mine.signal, onChange: setState });
  };
  const retry = () => {
    if (chosen.current) {
      choose(chosen.current);
    }
  };
  const cancel = () => {
    current.current?.abort();
    setState(START);
    setSaid(C.cancelled);
  };
  const again = () => {
    setState(START);
    setSaid(C.next);
  };
  const forget = () => setState(START);
  return { ...state, said, choose, forget, retry, cancel, again };
}
