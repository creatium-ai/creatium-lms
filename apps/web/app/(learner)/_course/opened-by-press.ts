'use client';

import { useEffect } from 'react';

/** Where the last pressed link leads. Null once Back or Forward moved the learner instead. */
let pressed: string | null = null;

function note({ target }: MouseEvent): void {
  const link = target instanceof Element ? target.closest('a') : null;
  if (link !== null) {
    pressed = link.pathname;
  }
}

function forget(): void {
  pressed = null;
}

/** For the frame around every page: a press comes before the page it opens. */
export function useNotedPresses(): void {
  useEffect(() => {
    document.addEventListener('click', note, true);
    // Next draws the page on this same event, so the press is forgotten first.
    window.addEventListener('popstate', forget, true);
    return () => {
      document.removeEventListener('click', note, true);
      window.removeEventListener('popstate', forget, true);
    };
  }, []);
}

/** Whether the learner opened this page with a press on its link. A press counts once. */
export function takePress(): boolean {
  const isOpened = pressed === window.location.pathname;
  if (isOpened) {
    pressed = null;
  }
  return isOpened;
}
