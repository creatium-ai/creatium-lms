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

/** Owns the request in flight and the results the picker can show. */
function useLibraryAnswers() {
  const [found, setFound] = useState<Found>(NOTHING);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const asked = useRef({ turn: 0, question: ALL, cursor: null as string | null });

  const load = useCallback(async (question: Question, cursor: string | null) => {
    const turn = asked.current.turn + 1;
    asked.current = { turn, question, cursor };
    setLoading(true);
    setFailure(null);
    if (cursor === null) {
      setFound(NOTHING);
    }
    const result = await ask(question, cursor);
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

  useEffect(() => {
    void load(ALL, null);
  }, [load]);

  return { found, loading, failure, asked, load };
}

/** The library, a page at a time. Only the answer to the latest question is shown. */
export function useLibraryItems(): LibraryItems {
  const { found, loading, failure, asked, load } = useLibraryAnswers();
  const { question, cursor } = asked.current;
  return {
    ...found,
    ...question,
    loading,
    failure,
    // From the ref, not from what was drawn: the search answers a moment after it was typed.
    find: (search) => void load({ ...asked.current.question, search: search.trim() }, null),
    filter: (kind) => void load({ ...asked.current.question, kind }, null),
    more: () => void load(question, found.next),
    retry: () => void load(question, cursor),
  };
}
