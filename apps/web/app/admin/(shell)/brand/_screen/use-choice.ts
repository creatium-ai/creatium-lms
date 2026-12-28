'use client';

import { useRef, useState } from 'react';
import type { Choice } from './brand-parts';
import type { Say } from './use-pictures';

/** The colors and the theme chosen here. */
export function useChoice(first: Choice, say: Say) {
  const [choice, setChoice] = useState(first);
  // As it is now, also once an answer comes to what was sent before the last change.
  const now = useRef(first);
  const change = (next: Choice) => {
    now.current = next;
    setChoice(next);
  };
  const edit = (part: Partial<Choice>) => {
    say(null);
    change({ ...now.current, ...part });
  };
  return { choice, now, change, edit };
}
