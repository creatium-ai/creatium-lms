import { useEffect, useRef, type RefObject } from 'react';

/** For the button that opens a form in its place: focus returns to it when the form closes. */
export function useFocusBack(editing: boolean): RefObject<HTMLButtonElement | null> {
  const button = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) {
      button.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);
  return button;
}
