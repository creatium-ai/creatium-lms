import { useLayoutEffect, useRef } from 'react';

/** "Show more" goes away with the last rows, so the first new row takes the focus. */
export function useNextFocus(count: number) {
  const list = useRef<HTMLDivElement>(null);
  const before = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = before.current;
    if (at === null || at === count) {
      return;
    }
    before.current = null;
    list.current?.querySelectorAll<HTMLElement>('[data-more-row]')[at]?.focus();
  }, [count]);
  const remember = () => {
    before.current = count;
  };
  return { list, remember };
}
