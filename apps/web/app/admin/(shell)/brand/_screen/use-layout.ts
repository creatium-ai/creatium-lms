import { STANDARD_LAYOUT, type LearnerLayout } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { changeLayoutAction } from './actions';
import type { BrandResult } from './change';
import { COPY, notSavedOf } from './copy';
import type { Message } from './Outcome';

type Layout = LearnerLayout;
export type SetLayout = <Key extends keyof Layout>(key: Key, value: Layout[Key]) => void;

export interface LayoutDraft {
  layout: Layout;
  set: SetLayout;
  note: string;
  problem: NonNullable<Message> | null;
}

/** Each choice shows at once and saves itself. One that was not saved goes back. */
export function useLayout(saved: Layout = STANDARD_LAYOUT): LayoutDraft {
  const [layout, setLayout] = useState(saved);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<LayoutDraft['problem']>(null);
  const live = useRef(saved);
  const waiting = useRef(Promise.resolve());
  const last = useRef(0);

  const save = async (key: keyof Layout, change: Partial<Layout>, turn: number): Promise<void> => {
    const result = await changeLayoutAction(change).catch((): BrandResult => ({
      kind: 'unreachable',
    }));
    const isLast = turn === last.current;
    if (result.kind === 'done') {
      live.current = { ...live.current, ...change };
      setNote(isLast ? COPY.saved : COPY.saving);
      return;
    }
    setProblem(notSavedOf(result));
    const back = { [key]: live.current[key] } as Partial<Layout>;
    // Unless it was changed again meanwhile.
    setLayout((now) => (now[key] === change[key] ? { ...now, ...back } : now));
    if (isLast) {
      setNote('');
    }
  };
  const set: SetLayout = (key, value) => {
    const turn = ++last.current;
    const change = { [key]: value } as Partial<Layout>;
    setLayout((before) => ({ ...before, ...change }));
    setProblem(null);
    setNote(COPY.saving);
    // One after the other, so the last press is also the last to be saved.
    waiting.current = waiting.current.then(() => save(key, change, turn));
  };
  return { layout, set, note, problem };
}
