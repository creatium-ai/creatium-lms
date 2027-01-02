'use client';

import { useEffect, useRef, type JSX } from 'react';
import { Words } from './styles';

/** What this step is about. Each new step takes the focus, as the button before it is gone. */
export function Heading({ children }: { children: string }): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Nothing has the focus when the button it was on went away. Else someone is busy elsewhere.
    if (document.activeElement === document.body) {
      heading.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <Words ref={heading} tabIndex={-1}>
      {children}
    </Words>
  );
}
