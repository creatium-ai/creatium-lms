'use client';

import { useEffect, useRef, useState } from 'react';

export interface UploadRun<State, Source = File> {
  file: Source;
  now: () => number;
  signal: AbortSignal;
  /** Hears every change, and nothing more once the run is stopped. */
  onChange: (state: State) => void;
}

export interface OneUploadOptions<State, Source = File> {
  /** Nothing is chosen. */
  start: State;
  run: (run: UploadRun<State, Source>) => Promise<void>;
  /** For a screen reader, when nothing else on the page says it. */
  words: { cancelled: string; next: string };
}

export interface OneUpload<Source = File> {
  /** What just happened, when nothing else on the page says it. */
  said: string;
  choose: (file: Source) => void;
  /** Another file was chosen that is not sent, so why the last one was refused is over. */
  forget: () => void;
  /** Sends the same file again, from its start. */
  retry: () => void;
  cancel: () => void;
  /** From what was added back to choosing. */
  again: () => void;
}

/** One upload at a time, in one piece, so stopping means starting again. */
export function useOneUpload<State, Source = File>({
  start,
  run,
  words,
}: OneUploadOptions<State, Source>) {
  const [state, setState] = useState(start);
  const [said, setSaid] = useState('');
  const current = useRef<AbortController | null>(null);
  const chosen = useRef<Source | null>(null);
  // Leaving the page ends the sending.
  useEffect(() => () => current.current?.abort(), []);

  const choose = (file: Source) => {
    current.current?.abort();
    const mine = new AbortController();
    current.current = mine;
    chosen.current = file;
    setSaid('');
    void run({ file, now: () => Date.now(), signal: mine.signal, onChange: setState });
  };
  const retry = () => {
    if (chosen.current) {
      choose(chosen.current);
    }
  };
  const cancel = () => {
    current.current?.abort();
    setState(start);
    setSaid(words.cancelled);
  };
  const again = () => {
    setState(start);
    setSaid(words.next);
  };
  const forget = () => setState(start);
  const upload: OneUpload<Source> = { said, choose, forget, retry, cancel, again };
  return { state, ...upload };
}
