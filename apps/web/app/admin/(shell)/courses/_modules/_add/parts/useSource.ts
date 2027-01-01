'use client';

import { useRef, useState } from 'react';
import { readStored } from '../../read-stored';
import { NONE, sourceOf, type Source, type Ticked } from './source';

export interface PickedCourse {
  id: string;
  title: string;
}

export type SourceView =
  { kind: 'none' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; source: Source };

/** The course that parts are taken from: which one, what is in it, and what is chosen of that. */
export function useSource() {
  const [picked, setPicked] = useState<PickedCourse | null>(null);
  const [view, setView] = useState<SourceView>({ kind: 'none' });
  const [ticked, setTicked] = useState<Ticked>(NONE);
  const turn = useRef(0);
  const pick = async ({ id, title }: PickedCourse): Promise<void> => {
    turn.current += 1;
    const mine = turn.current;
    setPicked({ id, title });
    setTicked(NONE);
    setView({ kind: 'loading' });
    const stored = await readStored(id);
    // Another course was chosen while this one was on its way.
    if (turn.current === mine) {
      setView(stored ? { kind: 'ready', source: sourceOf(stored) } : { kind: 'failed' });
    }
  };
  const again = async (): Promise<void> => {
    if (picked) {
      await pick(picked);
    }
  };
  return { picked, view, ticked, setTicked, pick, again };
}
