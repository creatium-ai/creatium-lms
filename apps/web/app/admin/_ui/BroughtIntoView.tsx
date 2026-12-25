'use client';

import { useEffect, useRef, type JSX, type ReactNode, type RefObject } from 'react';

/**
 * Scrolls to what a change answered when the answer appears, and again only for a new one: it can
 * be below the window or behind a phone's menu bar. The focus stays where it is.
 */
export function useBroughtIntoView<T extends HTMLElement>(message: object): RefObject<T | null> {
  const place = useRef<T>(null);
  useEffect(() => {
    // At once, so nothing glides for someone who asked for less motion.
    place.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [message]);
  return place;
}

/** For a message with no element of its own. The attribute keeps it clear of a phone's bars. */
export function BroughtIntoView(props: { message: object; children: ReactNode }): JSX.Element {
  const place = useBroughtIntoView<HTMLDivElement>(props.message);
  return (
    <div ref={place} data-brought-into-view>
      {props.children}
    </div>
  );
}
