'use client';

import { useEffect, useState } from 'react';
import type { DraftItem } from '../_modules/draft';
import { readSignedUp } from './actions';
import { signedUpText } from './copy';

const isSession = ({ id, content }: DraftItem): boolean =>
  id !== null && content.kind === 'session';

/**
 * What removing these lessons means for people who signed up for a date, and how many they are.
 * False where none of them is a classroom session that was saved.
 */
export function useSignedUp(
  courseId: string | undefined,
  items: readonly DraftItem[],
): string | false {
  // Undefined while it is read, and null when it could not be.
  const [count, setCount] = useState<number | null>();
  const ids = items
    .filter(isSession)
    .map(({ id }) => id)
    .join(' ');
  useEffect(() => {
    let isHere = true;
    const read = async (course: string) => {
      const found = await readSignedUp(course).catch(() => null);
      if (isHere) {
        setCount(found && ids.split(' ').reduce((sum, id) => sum + (found[id] ?? 0), 0));
      }
    };
    if (courseId !== undefined && ids !== '') {
      void read(courseId);
    }
    return () => {
      isHere = false;
    };
  }, [courseId, ids]);
  return ids !== '' && signedUpText(count ?? null);
}
