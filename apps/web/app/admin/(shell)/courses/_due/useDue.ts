import type { DueDate } from '@open-lms/contracts';
import { useState } from 'react';
import { draftOf, dueOf, type DueDraft } from './model';

export interface DueForm {
  draft: DueDraft;
  /** True once saving was tried with something that cannot be saved. */
  wrong: boolean;
  change: (draft: DueDraft) => void;
  /** What to save. Null marks the field instead. */
  read: () => DueDate | null;
}

export function useDue(due: DueDate = { kind: 'none' }): DueForm {
  const [draft, change] = useState(() => draftOf(due));
  const [tried, setTried] = useState(false);
  const read = (): DueDate | null => {
    setTried(true);
    return dueOf(draft);
  };
  return { draft, wrong: tried && dueOf(draft) === null, change, read };
}
