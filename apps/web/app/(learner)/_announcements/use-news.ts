'use client';

import type { LearnerAnnouncement } from '@open-lms/contracts';
import { useEffect, useState } from 'react';
import { readAnnouncements } from '../_client/announcements';

interface Read {
  items: readonly LearnerAnnouncement[];
  next: string | null;
  state: 'opening' | 'reading' | 'read' | 'failed';
  /** First new heading, last remaining heading, or -1 for the empty message. */
  focusAt?: number;
}
const NONE: Read = { items: [], next: null, state: 'opening' };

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
  const more = async (button: HTMLButtonElement): Promise<void> => {
    setRead({ ...read, state: 'reading', focusAt: undefined });
    const page = await readOn(courseId, read);
    const focusAt =
      page.state === 'read' && document.activeElement === button
        ? Math.min(read.items.length, page.items.length - 1)
        : undefined;
    setRead({ ...page, focusAt });
  };
  return { ...read, more };
}
