import { useState } from 'react';
import type { SaveResult } from '../_actions/change';
import type { FormValues } from './course-form';
import type { SeenForm } from './seen-form';
import { withTheirs, type TheirChanges } from './their-changes';

/**
 * The course the form changes. When someone else saved the same field first, the form takes the
 * course as it is now around what was typed, and the person decides by saving again.
 */
export function useSeenForm(opened: SeenForm) {
  const [seen, setSeen] = useState(opened);
  const [theirs, setTheirs] = useState<TheirChanges | null>(null);

  const catchUp = (
    typed: FormValues,
    result: SaveResult,
    replace: (values: FormValues) => void,
  ): void => {
    if (!('now' in result) || result.now === null) {
      setTheirs(null);
      return;
    }
    const kept = withTheirs(seen.initial, typed, result.now.initial);
    replace(kept.values);
    setSeen(result.now);
    setTheirs(kept);
  };

  return { seen, theirs, catchUp };
}
