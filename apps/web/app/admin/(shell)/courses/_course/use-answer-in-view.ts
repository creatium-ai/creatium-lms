import { useEffect, useRef, type RefObject } from 'react';

/**
 * For an answer that comes under the button that was pressed: the place it is said in is brought
 * into view. Focus stays on the button. `state` is what the answer can change of the page above it:
 * a page that grows there pushes the answer out of sight again.
 */
export function useAnswerInView(answer: unknown, state?: string): RefObject<HTMLDivElement | null> {
  const place = useRef<HTMLDivElement>(null);
  const last = useRef({ answer, state });
  useEffect(() => {
    // Only what is new: coming back to an old answer leaves the page where it is.
    const isNew = last.current.answer !== answer || last.current.state !== state;
    last.current = { answer, state };
    if (answer !== null && isNew) {
      // Not returned: some browsers answer a scroll with a promise, which is no clean-up.
      place.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [answer, state]);
  return place;
}
