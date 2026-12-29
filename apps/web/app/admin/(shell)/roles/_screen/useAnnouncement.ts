import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';

/** What a change did, and whether someone still has something to do for it. */
export type Say = (message: string, leftToDo?: boolean) => void;

export interface Announcement {
  said: string | null;
  leftToDo: boolean;
  /** How many changes were said, since two can be said in the same words. */
  changes: number;
  say: Say;
}

/** Says what a change did, here rather than on its row, which may have left the page. */
export function useAnnouncement(): Announcement {
  const router = useRouter();
  const [said, setSaid] = useState<string | null>(null);
  const [leftToDo, setLeftToDo] = useState(false);
  const [changes, setChanges] = useState(0);
  const say: Say = (message, left = false) => {
    setSaid(message);
    setLeftToDo(left);
    setChanges((count) => count + 1);
    refreshAfterChange(router);
  };
  return { said, leftToDo, changes, say };
}
