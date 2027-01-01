'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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

const NOBODY: Found = { people: [], next: null };

// A person can move between pages. Keep their position but use their latest eligibility.
function withPage({ people }: Found, page: Found): Found {
  const byId = new Map(people.map((person) => [person.id, person]));
  for (const person of page.people) {
    byId.set(person.id, person);
  }
  return { people: [...byId.values()], next: page.next };
}

const questionOf = (q: string, after: string | null) => ({
  ...(q === '' ? {} : { q }),
  ...(after === null ? {} : { after }),
});

const searchPeople = (q: string, after: string | null): Promise<SearchResult> =>
  searchPeopleAction(questionOf(q, after)).catch(() => ({ kind: 'unreachable' }));

/** Keep earlier pages only for the same search and while access still holds. */
const canKeepPages = (after: string | null, result: Exclude<SearchResult, Found>): boolean =>
  after !== null && !result.restart && result.kind !== 'signed_out' && result.kind !== 'forbidden';

/** Delay the read, not the removal of people from the previous search. */
function useFirstPage(query: string, ask: (q: string, after: string | null) => void) {
  useEffect(() => {
    if (!query) {
      ask('', null);
      return;
    }
    const timer = setTimeout(() => ask(query, null), 350);
    return () => clearTimeout(timer);
  }, [query, ask]);
}

/** The people found, a page at a time. Only the answer to the latest question is shown. */
export function useCandidates(): Candidates {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found>(NOBODY);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const asked = useRef(0);

  const ask = useCallback(async (q: string, after: string | null) => {
    asked.current += 1;
    const turn = asked.current;
    setLoading(true);
    setFailure(null);
    const result = await searchPeople(q, after);
    if (asked.current !== turn) {
      return;
    }
    setLoading(false);
    if (result.kind !== 'people') {
      setFailure(result);
      if (!canKeepPages(after, result)) {
        setFound(NOBODY);
      }
      return;
    }
    setFound((before) => withPage(after === null ? NOBODY : before, result));
  }, []);

  useFirstPage(query, ask);
  const search = (value: string) => {
    const next = value.trim();
    if (query !== next) {
      asked.current += 1;
      setQuery(next);
      setFound(NOBODY);
      setLoading(true);
      setFailure(null);
    }
  };
  const loadPage = () => void ask(query, found.next);
  return { ...found, loading, failure, search, loadPage };
}
