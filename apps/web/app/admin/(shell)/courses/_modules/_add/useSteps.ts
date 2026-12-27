'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { isLinked, type Choice } from './choices';
import { addressField, focusAddress } from './useAddForm';

const focusTile = (choice: Choice | null): void =>
  document.querySelector<HTMLElement>(`[data-choice="${choice}"]`)?.focus();

/** The step the dialog is at: null while it asks what is added. Focus goes along with it. */
export function useSteps(start: Choice | null) {
  const title = useRef<HTMLSpanElement>(null);
  const [choice, setChoice] = useState(start);
  // Kept once it was opened, so a search in it is still there after a look at another step.
  const [wasInLibrary, setInLibrary] = useState(start === 'library');
  const before = useRef(choice);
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
  // What has the focus as the dialog opens. Its fields are there only then.
  const first = useMemo(
    () => ({
      get current() {
        return isLinked(start) ? addressField() : title.current;
      },
    }),
    [start],
  );
  const go = (next: Choice | null) => {
    setChoice(next);
    setInLibrary((was) => was || next === 'library');
  };
  return { title, first, choice, wasInLibrary, go };
}

export type Steps = ReturnType<typeof useSteps>;
