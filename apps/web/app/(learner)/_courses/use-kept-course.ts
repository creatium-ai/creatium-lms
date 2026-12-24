'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { LEARNER_HOME, MY_COURSES_PATH } from '../_ui/routes';
import { ACTIVE_COURSE } from './active-course';

const KEEPS: readonly string[] = [LEARNER_HOME, MY_COURSES_PATH];

/**
 * Gives a link of the frame the course that was last picked as the active one, so the home and
 * the list of courses still open on it after a visit to another page.
 */
export function useKeptCourse(): (href: string) => string {
  const asked = useSearchParams().get(ACTIVE_COURSE);
  const [kept, setKept] = useState(asked);
  if (asked !== null && asked !== kept) {
    setKept(asked);
  }
  const query = kept ? `?${new URLSearchParams({ [ACTIVE_COURSE]: kept })}` : '';
  return (href) => (KEEPS.includes(href) ? `${href}${query}` : href);
}
