'use client';

import { type FoundLesson, MAX_SEARCH_LENGTH, MIN_LESSON_SEARCH_LENGTH } from '@open-lms/contracts';
import { useLayoutEffect, useRef, useState } from 'react';
import type { MyCourseList } from '../../_api/my-course';
import { notYetIn } from '../../_ui/not-yet-in';
import { findLessons } from '../_client/lesson-search';
import type { ClientFailure } from '../_client/learner-api';
import type { CourseFilter } from './filter-rows';

const PAUSE_MS = 300;

interface Found {
  /** What these lessons were found for. */
  words: string;
  items: readonly FoundLesson[];
  cursor: string | null;
  status: 'idle' | 'loading' | 'failed' | 'deactivated';
  /** Where the lessons added last start; -1 before any were added. */
  firstAdded: number;
}

export interface LessonsFound extends Found {
  /** Nobody knows yet what there is for the words typed last. */
  isSearching: boolean;
  /** The next lessons, or the same search again after it failed. */
  more: () => void;
}

const NONE: Found = { words: '', items: [], cursor: null, status: 'idle', firstAdded: -1 };

/** The words to look for, or none: lessons have no state, so only "All" searches them. */
function wordsOf({ shown, query }: CourseFilter): string {
  const words = query.trim();
  const fits = words.length >= MIN_LESSON_SEARCH_LENGTH && words.length <= MAX_SEARCH_LENGTH;
  return shown === 'all' && fits ? words : '';
}

/** An undivided course is found as itself. */
export const keyOfLesson = ({ itemId, courseId }: FoundLesson): string => itemId ?? courseId;

type Page = Awaited<ReturnType<typeof findLessons>>;

/** The lesson to go on from has another place now, so only the first page can be asked for. */
const hasMoved = (cursor: string | null, page: Page): boolean =>
  cursor !== null && !page.ok && page.failure.code === 'validation_failed';

/** Keep visible matches during a temporary failure while restarting the same search at page one. */
const canKeepMatches = (now: Found, words: string, status: number): boolean =>
  now.words === words && (status === 0 || status === 429 || status >= 500);

function refused(now: Found, words: string, cursor: string | null, failure: ClientFailure): Found {
  const { code, status } = failure;
  if (status === 403 && code === 'deactivated') {
    return { ...NONE, words, status: 'deactivated' };
  }
  if (status === 401 || status === 403) {
    return { ...NONE, words, status: 'failed' };
  }
  const before = cursor === null ? [] : now.items;
  return {
    words,
    items: canKeepMatches(now, words, status) ? now.items : before,
    cursor: before.length > 0 ? cursor : null,
    status: 'failed',
    firstAdded: -1,
  };
}

function withPage(now: Found, words: string, cursor: string | null, page: Page): Found {
  if (!page.ok) {
    return refused(now, words, cursor, page.failure);
  }
  const before = cursor === null ? [] : now.items;
  const added = notYetIn(before, page.data.items, keyOfLesson);
  return {
    words,
    items: [...before, ...added],
    cursor: page.data.nextCursor,
    status: 'idle',
    firstAdded: now.status === 'loading' && added.length > 0 ? before.length : -1,
  };
}

/** Requests belong to the current list and words, including when reading the next page. */
function useLessonPages(words: string, first: MyCourseList) {
  const [found, setFound] = useState(NONE);
  const source = useRef(first);
  const generation = useRef(0);
  const ask = async (cursor: string | null): Promise<void> => {
    const requested = generation.current;
    const page = await findLessons(words, cursor);
    // They typed on, or left: this answer is to a question nobody asks any more.
    if (requested !== generation.current) {
      return;
    }
    if (hasMoved(cursor, page)) {
      await ask(null);
    } else {
      setFound((now) => withPage(now, words, cursor, page));
    }
  };
  useLayoutEffect(() => {
    // Keep matches while typing, but a fresh list may no longer grant access to those lessons.
    const keep = words !== '' && source.current === first;
    source.current = first;
    setFound((old) => (keep ? { ...NONE, items: old.items } : NONE));
    if (words === '') {
      return undefined;
    }
    const pause = setTimeout(() => void ask(null), PAUSE_MS);
    return () => {
      clearTimeout(pause);
      generation.current += 1;
    };
  }, [first, words]);
  const more = (): void => {
    if (found.status !== 'loading' && found.words === words) {
      setFound((now) => ({ ...now, status: 'loading' }));
      void ask(found.cursor);
    }
  };
  return { found, more };
}

/** Lessons with the typed words in them, once the person stops typing. */
export function useFoundLessons(filter: CourseFilter, first: MyCourseList): LessonsFound {
  const words = wordsOf(filter);
  const { found, more } = useLessonPages(words, first);
  return {
    ...(words === '' ? NONE : found),
    isSearching: words !== '' && (found.words !== words || found.status === 'loading'),
    more,
  };
}
