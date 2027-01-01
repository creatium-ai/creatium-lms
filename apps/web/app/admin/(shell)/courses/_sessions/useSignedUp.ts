'use client';

import { useEffect, useState } from 'react';
import type { DraftItem } from '../_modules/draft';
import { isSavedSession } from '../_modules/module-asked';
import { readSignedUp } from './actions';
import { keptText, signedUpText } from './copy';

/**
 * How many people are on dates to come of these classroom sessions, or of all in the course.
 * Undefined while it is read, and null when it could not be. Without a course nothing is read.
 */
function useCount(courseId: string | undefined, among: string | null): number | null | undefined {
  const [count, setCount] = useState<number | null>();
  useEffect(() => {
    let isHere = true;
    const read = async (course: string) => {
      const found = await readSignedUp(course).catch(() => null);
      if (isHere) {
        const ids = among?.split(' ') ?? Object.keys(found ?? {});
        setCount(found && ids.reduce((sum, id) => sum + (found[id] ?? 0), 0));
      }
    };
    if (courseId !== undefined && among !== '') {
      void read(courseId);
    }
    return () => {
      isHere = false;
    };
  }, [courseId, among]);
  return count;
}

const idsOf = (items: readonly DraftItem[]): string =>
  items
    .filter(isSavedSession)
    .map(({ id }) => id)
    .join(' ');

/**
 * What removing these lessons means for people who signed up for a date, and how many they are.
 * False where none of them is a classroom session that was saved.
 */
export function useSignedUp(
  courseId: string | undefined,
  items: readonly DraftItem[],
): string | false {
  const ids = idsOf(items);
  const count = useCount(courseId, ids);
  return ids !== '' && signedUpText(count ?? null);
}

/** How many people are on dates of these lessons, null where that cannot be known. */
export function useSignUpCount(
  courseId: string | undefined,
  items: readonly DraftItem[],
): number | null | undefined {
  const count = useCount(courseId, idsOf(items));
  return courseId === undefined ? null : count;
}

/** The same of unpublishing the course. Without one, nothing is read or said. */
export function useKeptInCourse(courseId: string | undefined): string | false {
  const count = useCount(courseId, null);
  return courseId !== undefined && keptText(count ?? null);
}
