'use client';

import type { LearnerAnnouncement } from '@open-lms/contracts';
import { useEffect, useState } from 'react';
import { readAnnouncements } from '../_client/announcements';

interface Read {
  items: readonly LearnerAnnouncement[];
  next: string | null;
  state: 'reading' | 'read' | 'failed';
}
const NONE: Read = { items: [], next: null, state: 'reading' };

/** What there is after one more page was asked for. A failed one leaves the pages before it. */
async function readOn(courseId: string, before: Read): Promise<Read> {
  const result = await readAnnouncements(courseId, before.next).catch(() => null);
  return result?.ok
    ? {
        items: [...before.items, ...result.data.items],
        next: result.data.nextCursor,
        state: 'read',
      }
    : { ...before, state: 'failed' };
}

/** The announcements of a course, a page at a time. `more` also tries again. */
export function useNews(courseId: string) {
  const [read, setRead] = useState(NONE);
  useEffect(() => {
    let left = false;
    void readOn(courseId, NONE).then((first) => {
      if (!left) {
        setRead(first);
      }
    });
    return () => {
      left = true;
    };
  }, [courseId]);
  const more = async (): Promise<void> => {
    setRead({ ...read, state: 'reading' });
    setRead(await readOn(courseId, read));
  };
  return { ...read, more };
}
