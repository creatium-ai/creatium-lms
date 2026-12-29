'use client';

import { useEffect, useRef, useState } from 'react';

/** The focus is in the panel, or the press took it to a part of the page that only holds others. */
function isLeftBehind(root: HTMLElement | null, target: Node): boolean {
  const at = document.activeElement;
  if (!(at instanceof HTMLElement)) {
    return false;
  }
  return root?.contains(at) || (at.tabIndex < 0 && at.contains(target));
}

/**
 * The panel under a cover. Escape or a press anywhere else closes it, and its button has the focus
 * again, unless the press gave it to something else.
 */
export function useCoverPanel() {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const close = (target: Node, focus?: FocusOptions): void => {
      const goesBack = isLeftBehind(root.current, target);
      setIsOpen(false);
      if (goesBack) {
        button.current?.focus(focus);
      }
    };
    // At the end of the press: closing at its start could move the button that is being pressed.
    const onPress = ({ target }: MouseEvent): void => {
      if (target instanceof Node && !root.current?.contains(target)) {
        // The person is looking at what they pressed.
        close(target, { preventScroll: true });
      }
    };
    const onKey = ({ key, target }: KeyboardEvent): void => {
      if (key === 'Escape' && target instanceof Node) {
        close(target);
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
