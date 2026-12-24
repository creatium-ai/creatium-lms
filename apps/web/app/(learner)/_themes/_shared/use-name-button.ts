import { useEffect, useRef, type RefObject } from 'react';

/**
 * The button that starts a change of the name. Leaving the field, saved or not, goes back to it;
 * not when what holds them was closed by then.
 */
export function useNameButton(
  editing: boolean,
  isShown: () => boolean = () => true,
): RefObject<HTMLButtonElement | null> {
  const nameButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing && isShown()) {
      nameButton.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing, isShown]);
  return nameButton;
}
