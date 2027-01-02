'use client';

import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { FocusRoot } from './Video.styles';

interface Props {
  children: ReactNode;
  /** A delayed confirmation should leave focus where the learner moved it. */
  onlyIfLost?: boolean;
}

/** Something that replaced what the learner was using: it takes focus so it is read out. */
export function Focused({ children, onlyIfLost = false }: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!onlyIfLost || document.activeElement === document.body) {
      root.current?.focus();
    }
  }, [onlyIfLost]);
  return (
    <FocusRoot ref={root} tabIndex={-1}>
      {children}
    </FocusRoot>
  );
}
