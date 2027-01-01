'use client';

import type {
  CourseAnnouncement,
  CourseAnnouncements,
  CreateAnnouncementBody,
  EditAnnouncementBody,
} from '@open-lms/contracts';
import { useState } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import type { SaveResult } from './actions';

export interface AnnouncementCalls {
  more: (courseId: string, cursor: string) => Promise<CourseAnnouncements | null>;
  add: (courseId: string, body: CreateAnnouncementBody) => Promise<SaveResult>;
  edit: (
    place: { courseId: string; announcementId: string },
    body: EditAnnouncementBody,
  ) => Promise<SaveResult>;
  remove: (place: { courseId: string; announcementId: string }) => Promise<string>;
}
export type Listed = CourseAnnouncements;

/** Puts the first page as it is now before the later pages that were asked for. */
const joined = (first: Listed, later: readonly CourseAnnouncement[]): CourseAnnouncement[] => [
  ...first.items,
  ...later.filter(({ id }) => !first.items.some((item) => item.id === id)),
];

/** The list as the server has it, with the pages that were asked for since. */
export function useAnnouncements(courseId: string, first: Listed, calls: AnnouncementCalls) {
  const [seen, setSeen] = useState(first);
  const [later, setLater] = useState<Listed | null>(null);
  const [state, setState] = useState<'reading' | 'failed' | null>(null);
  if (seen !== first) {
    // Something was added, changed or deleted: later pages are read again from here.
    setSeen(first);
    setLater(null);
    setState(null);
  }
  const next = later === null ? first.nextCursor : later.nextCursor;
  const more = async (): Promise<void> => {
    if (next === null) {
      return;
    }
    setState('reading');
    const page = await unlessOld(calls.more(courseId, next), null);
    setState(page === null ? 'failed' : null);
    if (page !== null) {
      setLater({ items: [...(later?.items ?? []), ...page.items], nextCursor: page.nextCursor });
    }
  };
  return { items: joined(first, later?.items ?? []), next, state, more };
}
