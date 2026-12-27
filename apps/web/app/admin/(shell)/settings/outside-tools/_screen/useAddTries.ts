import { useRef, useState } from 'react';
import { newId } from '../../../../../_ui/new-id';
import type { ToolValues } from '../_state/form';

/** What the tries to add one tool share. */
export function useAddTries() {
  // The same for every try, so the tool is registered once.
  const [addKey] = useState(newId);
  const pasted = useRef<string[]>([]);
  /** Records the try. True when an earlier one pasted another key than these values. */
  const sending = ({ keyKind, keyText }: ToolValues): boolean => {
    if (keyKind !== 'public_key') {
      return false;
    }
    const key = keyText.trim();
    const isOther = pasted.current.some((before) => before !== key);
    pasted.current = [...pasted.current, key];
    return isOther;
  };
  return { addKey, sending };
}
