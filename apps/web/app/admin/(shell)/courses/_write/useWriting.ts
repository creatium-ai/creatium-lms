'use client';

import { cutText, hasPackage, type LessonPage, type PageDoc } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBook } from './useBook';
import { PAGE_CALLS, type PageCalls } from './pages-client';
import { Saver } from './saver';
import { WRITE_COPY, type SaveState } from './write-copy';
import { oneLine } from '../_modules/draft';
import { firstHeading } from './clean-doc';

const MAX_TITLE = 200;
const EMPTY_DOC: PageDoc = { type: 'doc', content: [] };

/** What is written, as what holds the lesson needs it. */
export interface Written {
  title: string;
  pageId: string;
  /** The page says where a package plays. */
  hasPackage?: true;
}

/** Someone else gave the page this name while it was written. */
export interface Renamed {
  title: string;
  /** Takes the name that was chosen, or that of the writer when it is left out. */
  settle: (chosen?: string) => void;
}

export interface WritingOptions {
  title: string;
  /** The page as it is now. Null: the first words make one. */
  page: LessonPage | null;
  savedPageId?: string | null;
  /** The page is that of something else, such as the library: a change goes into a new one. */
  isCopy: boolean;
  /** What holds it knows this very page: it keeps its title, and never goes on as a new one. */
  isInPlace?: boolean;
  onWritten: (written: Written) => void;
}

const titleOf = (typed: string, doc: PageDoc): string =>
  cutText(oneLine(typed) || oneLine(firstHeading(doc)) || WRITE_COPY.untitled, MAX_TITLE).trimEnd();

/** Part of the browser's Navigation API, which not every browser has. */
interface Leaving extends Event {
  navigationType: 'push' | 'reload' | 'replace' | 'traverse';
}
const navigationOf = (from: Window): EventTarget | undefined =>
  (from as Window & { navigation?: EventTarget }).navigation;

/**
 * A browser asks before it closes a tab with words that are not kept yet. Back asks only when they
 * could not be kept: otherwise they are saved on the way out.
 */
function useLeaveWarning(saver: Saver): void {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => (saver.isDue ? event.preventDefault() : undefined);
    const save = () => (document.visibilityState === 'hidden' ? void saver.flush() : undefined);
    const ask = (event: Event) => {
      const isBack = (event as Leaving).navigationType === 'traverse' && event.cancelable;
      if (isBack && saver.isStuck && !window.confirm(WRITE_COPY.leaveAsk)) {
        event.preventDefault();
      }
    };
    const navigation = navigationOf(window);
    navigation?.addEventListener('navigate', ask);
    window.addEventListener('beforeunload', warn);
    document.addEventListener('visibilitychange', save);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('visibilitychange', save);
      navigation?.removeEventListener('navigate', ask);
      saver.leave();
    };
  }, [saver]);
}

/** What is written now, and telling what holds the lesson of it, once for each change. */
function useTelling(options: WritingOptions, title: string) {
  const { page } = options;
  const now = useRef({ title, doc: page?.doc ?? EMPTY_DOC, pageId: page?.id ?? null, options });
  useEffect(() => {
    now.current = { ...now.current, title, options };
  });
  const told = useRef<Written | null>(null);
  const tell = useCallback(() => {
    const { pageId, doc, title: typed, options: latest } = now.current;
    const written: Written | null =
      pageId === null
        ? null
        : { title: titleOf(typed, doc), pageId, ...(hasPackage(doc) && { hasPackage: true }) };
    if (written && JSON.stringify(written) !== JSON.stringify(told.current)) {
      told.current = written;
      latest.onWritten(written);
    }
  }, []);
  return { now, tell };
}

type Now = ReturnType<typeof useTelling>;

/** Keeps everything, also an empty page when `isForced`. False when something could not be. */
const useKeep = (saver: Saver, { now, tell }: Now) =>
  useCallback(
    async (isForced: boolean) => {
      const { doc, title, pageId } = now.current;
      // Only a title so far is a lesson too, and so is an empty page that something is put in.
      if (pageId === null && !saver.isDue && (isForced || title.trim() !== '')) {
        saver.write(doc);
      }
      const isKept = await saver.flush();
      tell();
      return isKept;
    },
    [saver, now, tell],
  );

function useHistoryPage(saver: Saver, { now, tell }: Now, original: LessonPage | null) {
  const [fromLibrary] = useState(original !== null && !saver.saved);
  // A restore can replace the chapter and remount its editor.
  const [note, setNote] = useState<string | null>(null);
  const returnFocus = useRef(false);
  const current = () => {
    const page = saver.saved ?? original;
    if (!page) {
      return null;
    }
    const { doc, options } = now.current;
    const source = options.savedPageId ?? original?.id;
    const sourcePageId = source === page.id ? null : source;
    const savedPageId = fromLibrary && !options.savedPageId ? null : sourcePageId;
    return { ...page, doc, isCopy: !saver.saved, sourcePageId, savedPageId };
  };
  const restored = ({ id, revision, doc }: LessonPage) => {
    saver.restored({ id, revision });
    now.current.doc = doc;
    now.current.pageId = id;
    tell();
  };
  return {
    current,
    restored,
    note,
    setNote,
    returnFocus,
    hasPage: Boolean(saver.saved ?? original),
  };
}

/** A page that is gone is told of, and never made anew: nothing would name the new one. */
const inPlace = (calls: PageCalls): PageCalls => ({
  ...calls,
  add: () => Promise.resolve({ ok: false, code: 'not_found', passes: false }),
});

/** The title and the words while they are written, and keeping them. */
export function useWriting(options: WritingOptions) {
  const [title, setTitle] = useState(options.title);
  const [state, setState] = useState<SaveState>('quiet');
  const [isClosing, setClosing] = useState(false);
  const { page, isCopy, isInPlace = false } = options;
  const { now, tell } = useTelling(options, title);
  const [saver] = useState(
    () =>
      new Saver({
        page: isCopy ? null : page,
        calls: isInPlace ? inPlace(PAGE_CALLS) : PAGE_CALLS,
        onState: setState,
        onSaved: (pageId) => {
          now.current.pageId = pageId;
          tell();
        },
      }),
  );
  useLeaveWarning(saver);
  const write = useCallback(
    (doc: PageDoc) => {
      const { doc: before, pageId } = now.current;
      now.current.doc = doc;
      const isBlank = pageId === null && doc.content.length === 0 && !saver.isDue;
      if (!isBlank && JSON.stringify(doc) !== JSON.stringify(before)) {
        saver.write(doc);
      }
    },
    [saver, now],
  );
  const keep = useKeep(saver, { now, tell });
  const history = useHistoryPage(saver, { now, tell }, page);
  const part = useBook(page?.doc ?? EMPTY_DOC, write);
  const closing = { isClosing, setClosing, isInPlace };
  return { title, setTitle, state, saver, keep, ...closing, history, ...part };
}

export type Writing = ReturnType<typeof useWriting>;
