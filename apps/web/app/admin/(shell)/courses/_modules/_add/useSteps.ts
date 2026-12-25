'use client';

import { useEffect, useRef, useState } from 'react';
import { isLinked, type Choice } from './choices';
import { focusAddress } from './useAddForm';

const focusTile = (choice: Choice | null): void =>
  document.querySelector<HTMLElement>(`[data-choice="${choice}"]`)?.focus();

/** The step the dialog is at: null while it asks what is added. Focus goes along with it. */
export function useSteps(start: Choice | null) {
  const title = useRef<HTMLSpanElement>(null);
  const [choice, setChoice] = useState(start);
  // Kept once it was opened, so a search in it is still there after a look at another step.
  const [wasInLibrary, setInLibrary] = useState(start === 'library');
  const before = useRef<Choice | null>(null);
  useEffect(() => {
    const last = before.current;
    before.current = choice;
    if (choice === last) {
      return;
    }
    if (choice === null) {
      focusTile(last);
    } else if (isLinked(choice)) {
      focusAddress();
    } else {
      title.current?.focus();
    }
  }, [choice]);
  const go = (next: Choice | null) => {
    setChoice(next);
    setInLibrary((was) => was || next === 'library');
  };
  return { title, choice, wasInLibrary, go };
}

export type Steps = ReturnType<typeof useSteps>;
