import { useRef, useState } from 'react';
import { saveActiveCourse } from '../_client/learner-api';

export interface SavedChoice {
  save: (courseId: string) => void;
  /** The last choice was refused, or no answer came. */
  isUnsure: boolean;
}

/**
 * Keeps the active course in the person's account. Picks go one after another, so the last one is
 * the one that stays. `canSave` is false for an API that does not keep it.
 */
export function useSavedChoice(canSave: boolean): SavedChoice {
  const [isUnsure, setIsUnsure] = useState(false);
  const picks = useRef(0);
  const sending = useRef<Promise<void>>(Promise.resolve());
  const save = (courseId: string): void => {
    if (!canSave) {
      return;
    }
    picks.current += 1;
    const pick = picks.current;
    const isLast = (): boolean => pick === picks.current;
    sending.current = sending.current.then(async () => {
      if (!isLast()) {
        return;
      }
      const { ok } = await saveActiveCourse(courseId);
      if (isLast()) {
        setIsUnsure(!ok);
      }
    });
  };
  return { save, isUnsure };
}
