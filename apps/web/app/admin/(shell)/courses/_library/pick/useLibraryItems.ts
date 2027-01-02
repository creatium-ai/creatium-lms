'use client';

import type { LibraryKind } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Failure } from '../../_actions/outcome';
import { findItemsAction } from './actions';
import type { FindResult, LibraryPick } from './find-items';

interface Found {
  items: LibraryPick[];
  next: string | null;
}

interface Question {
  search: string;
  /** Null for every type. */
  kind: LibraryKind | null;
}

/** What the library holds for the question that was asked last. */
export interface LibraryItems extends Found, Question {
  loading: boolean;
  failure: Failure | null;
  find: (search: string) => void;
  filter: (kind: LibraryKind | null) => void;
  more: () => void;
  /** Asks again for what failed: the question, or its next page. */
  retry: () => void;
}

const NOTHING: Found = { items: [], next: null };

const ALL: Question = { search: '', kind: null };

const ask = ({ search, kind }: Question, cursor: string | null): Promise<FindResult> =>
  findItemsAction({
    ...(search === '' ? {} : { search }),
    ...(kind === null ? {} : { kind }),
    ...(cursor === null ? {} : { cursor }),
  }).catch(() => ({ kind: 'unreachable' }));

interface Request {
  turn: number;
  question: Question;
  cursor: string | null;
}

function useLibraryAnswers() {
  const [found, setFound] = useState<Found>(NOTHING);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const asked = useRef<Request>({ turn: 0, question: ALL, cursor: null });

  const begin = useCallback((question: Question, cursor: string | null) => {
    asked.current = { turn: asked.current.turn + 1, question, cursor };
    setLoading(true);
    setFailure(null);
    if (cursor === null) {
      setFound(NOTHING);
    }
    return asked.current;
  }, []);

  const receive = useCallback(({ turn, question, cursor }: Request, result: FindResult) => {
    if (asked.current.turn !== turn) {
      return;
    }
    setLoading(false);
    if (result.kind === 'found') {
      const { items, next } = result;
      setFound((before) => ({ next, items: cursor ? [...before.items, ...items] : items }));
      return;
    }
    setFailure(result);
    if (result.kind === 'signed_out' || result.kind === 'forbidden') {
      // Start again with fresh results if access returns.
      asked.current = { turn, question, cursor: null };
      setFound(NOTHING);
    }
  }, []);

  return { found, loading, failure, asked, begin, receive };
}

/** Invalidate old pages immediately, even when the next read waits for typing to stop. */
function useLibraryRequests() {
  const { begin, receive, asked, ...state } = useLibraryAnswers();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const load = useCallback(
    (question: Question, cursor: string | null) => {
      clearTimeout(timer.current);
      const previous = asked.current.question;
      const request = begin(question, cursor);
      const read = () => void ask(question, cursor).then((result) => receive(request, result));
      if (question.search && question.search !== previous.search) {
        timer.current = setTimeout(read, 350);
      } else {
        read();
      }
    },
    [asked, begin, receive],
  );
  useEffect(() => {
    load(ALL, null);
    return () => clearTimeout(timer.current);
  }, [load]);

  return { ...state, asked, load };
}

/** The library, a page at a time. Only the answer to the latest question is shown. */
export function useLibraryItems(): LibraryItems {
  const { found, loading, failure, asked, load } = useLibraryRequests();
  const { question, cursor } = asked.current;
  return {
    ...found,
    ...question,
    loading,
    failure,
    find: (search) => {
      if (search.trim() !== asked.current.question.search) {
        load({ ...asked.current.question, search: search.trim() }, null);
      }
    },
    filter: (kind) => load({ ...asked.current.question, kind }, null),
    more: () => load(question, found.next),
    retry: () => load(question, cursor),
  };
}
