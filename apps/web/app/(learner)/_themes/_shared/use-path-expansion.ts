import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';

/** Show all removes its button. Continue there, in this path, if it had focus. */
export function usePathExpansion() {
  const list = useRef<HTMLOListElement>(null);
  const [expanded, setExpanded] = useState(false);
  const firstNew = useRef<number | null>(null);

  function showAll(event: MouseEvent<HTMLButtonElement>) {
    if (event.currentTarget === document.activeElement) {
      firstNew.current = list.current?.children.length ?? null;
    }
    setExpanded(true);
  }

  useLayoutEffect(() => {
    const index = firstNew.current;
    firstNew.current = null;
    if (index === null || document.activeElement !== document.body) {
      return;
    }
    const row = list.current?.children.item(index);
    if (!(row instanceof HTMLElement)) {
      return;
    }
    const link = row.querySelector<HTMLAnchorElement>('a[href]');
    if (!link) {
      row.tabIndex = -1;
    }
    // A link at the edge of the viewport can be behind the fixed navigation.
    (link ?? row).focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'center' });
  }, [expanded]);

  return { list, expanded, showAll };
}
