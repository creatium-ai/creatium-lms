'use client';

import { useEffect, useRef, useState } from 'react';

/** The panel under a cover. Escape or a press anywhere else closes it. */
export function useCoverPanel() {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    // At the end of the press: closing at its start could move the button that is being pressed.
    const onPress = ({ target }: MouseEvent): void => {
      if (target instanceof Node && !root.current?.contains(target)) {
        setIsOpen(false);
      }
    };
    const onKey = ({ key }: KeyboardEvent): void => {
      if (key === 'Escape') {
        const isInside = root.current?.contains(document.activeElement);
        setIsOpen(false);
        if (isInside) {
          button.current?.focus();
        }
      }
    };
    document.addEventListener('click', onPress);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onPress);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return { root, button, isOpen, toggle: () => setIsOpen(!isOpen) };
}
