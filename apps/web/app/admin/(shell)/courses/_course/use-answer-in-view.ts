import { useEffect, useRef, type RefObject } from 'react';

/**
 * For an answer that comes under the button that was pressed: the place it is said in is brought
 * into view. Focus stays on the button.
 */
export function useAnswerInView(answer: unknown): RefObject<HTMLDivElement | null> {
  const place = useRef<HTMLDivElement>(null);
  const last = useRef(answer);
  useEffect(() => {
    // Only a new answer: coming back to an old one leaves the page where it is.
    if (answer !== null && last.current !== answer) {
      // Not returned: some browsers answer a scroll with a promise, which is no clean-up.
      place.current?.scrollIntoView({ block: 'nearest' });
    }
    last.current = answer;
  }, [answer]);
  return place;
}
