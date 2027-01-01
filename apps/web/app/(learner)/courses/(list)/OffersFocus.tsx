'use client';

import { useEffect, useRef } from 'react';
import { ENROLL } from '../../_themes/_shared/Enroll';

/**
 * "Try again" goes away once the courses to join are read, so the focus moves to the first of
 * them, or to the heading where none is on screen. Whoever moved on keeps the focus.
 */
export function OffersFocus({ failed }: { failed: boolean }): null {
  const hadFailed = useRef(failed);
  useEffect(() => {
    if (hadFailed.current && !failed && document.activeElement === document.body) {
      const offer = document.querySelector<HTMLElement>(`[${ENROLL}]`);
      const heading = document.querySelector('h1');
      if (heading && !offer) {
        heading.tabIndex = -1;
      }
      (offer ?? heading)?.focus();
    }
    hadFailed.current = failed;
  }, [failed]);
  return null;
}
