'use client';

import { useState } from 'react';
import type { Part } from '../(shell)/courses/_form/keep-parts';
import { changeOf, saveSeen, type Saved, type Seen, type Sending, type Theirs } from './save-seen';

/**
 * What a form opened with, however often the page is drawn since, and what someone else saved
 * first. Left out, `theirs` says there is nothing to tell; null: it could not be read.
 */
export function useSeen<T extends object>(opened: T) {
  const [seen, setSeen] = useState<Seen<T>>({ was: opened, lost: [] });
  const [theirs, setTheirs] = useState<Theirs | null>();
  const save = async <Answer>(typed: T, sending: Sending<T, Answer>): Promise<Saved<T, Answer>> => {
    setTheirs(undefined);
    const saved = await saveSeen(typed, seen, sending);
    setSeen(saved.seen);
    setTheirs(saved.theirs);
    return saved;
  };
  return {
    theirs,
    save,
    changeOf: (typed: T, parts: readonly Part<T>[]) => changeOf(typed, seen, parts),
  };
}
