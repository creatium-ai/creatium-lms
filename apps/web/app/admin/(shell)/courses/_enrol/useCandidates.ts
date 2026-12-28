'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { notYetIn } from '../../../../_ui/not-yet-in';
import { searchPeopleAction } from '../_actions/actions';
import type { Candidate, SearchResult } from '../_actions/enrol';
import type { Failure } from '../_actions/outcome';

export interface Candidates {
  people: Candidate[];
  next: string | null;
  loading: boolean;
  failure: Failure | null;
  search: (q: string) => void;
  /** The cursor advances only on success, so this also retries a failed page. */
  loadPage: () => void;
}

interface Found {
  people: Candidate[];
  next: string | null;
}

const idOf = ({ id }: Candidate): string => id;

const NOBODY: Found = { people: [], next: null };

const withPage = ({ people }: Found, page: Found): Found => ({
  people: [...people, ...notYetIn(people, page.people, idOf)],
  next: page.next,
});

const questionOf = (q: string, after: string | null) => ({
  ...(q === '' ? {} : { q }),
  ...(after === null ? {} : { after }),
});

const searchPeople = (q: string, after: string | null): Promise<SearchResult> =>
  searchPeopleAction(questionOf(q, after)).catch(() => ({ kind: 'unreachable' }));

/** The people found, a page at a time. Only the answer to the latest question is shown. */
export function useCandidates(): Candidates {
  const [found, setFound] = useState<Found>(NOBODY);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const asked = useRef({ turn: 0, q: '' });

  const ask = useCallback(async (q: string, after: string | null) => {
    const turn = asked.current.turn + 1;
    asked.current = { turn, q };
    setLoading(true);
    setFailure(null);
    const result = await searchPeople(q, after);
    if (asked.current.turn !== turn) {
      return;
    }
    setLoading(false);
    if (result.kind !== 'people') {
      setFailure(result);
      // Keep earlier pages only for the same search and while access still holds.
      if (
        after === null ||
        result.restart ||
        result.kind === 'signed_out' ||
        result.kind === 'forbidden'
      ) {
        setFound(NOBODY);
      }
      return;
    }
    setFound((before) => withPage(after === null ? NOBODY : before, result));
  }, []);

  useEffect(() => {
    void ask('', null);
  }, [ask]);

  return {
    ...found,
    loading,
    failure,
    search: (q) => void ask(q.trim(), null),
    loadPage: () => void ask(asked.current.q, found.next),
  };
}
