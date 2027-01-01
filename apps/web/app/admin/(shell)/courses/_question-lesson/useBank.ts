'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Failure } from '../_actions/outcome';
import { findQuestionsAction } from './actions';
import type { QuestionPick, QuestionsFound } from './find';

interface Shown {
  items: readonly QuestionPick[];
  total: number;
  categories: readonly string[];
}

interface Asking {
  search: string;
  loading: boolean;
  failure: Failure | null;
}

const NOTHING: Shown = { items: [], total: 0, categories: [] };
const UNREACHABLE = { kind: 'unreachable' } as const;

const ask = (asked: Parameters<typeof findQuestionsAction>[0]): Promise<QuestionsFound> =>
  findQuestionsAction(asked).catch(() => UNREACHABLE);

/** The words of the questions that were seen, by their ids. */
function useWords(chosen: readonly string[]) {
  const [words, setWords] = useState<ReadonlyMap<string, string>>(new Map());
  const learn = useCallback((items: readonly QuestionPick[]) => {
    setWords((now) => new Map([...now, ...items.map(({ id, text }) => [id, text] as const)]));
  }, []);
  const first = useRef(chosen);
  useEffect(() => {
    if (first.current.length > 0) {
      void ask({ ids: first.current.join(',') }).then(
        (answer) => answer.kind === 'found' && learn(answer.items),
      );
    }
  }, [learn]);
  return { words, learn };
}

/** How many questions a category has now. Null while that is not known. */
function useCategoryCount(category: string | null): number | null {
  const [known, setKnown] = useState<{ category: string; total: number } | null>(null);
  useEffect(() => {
    if (category !== null) {
      void ask({ category }).then(
        (answer) => answer.kind === 'found' && setKnown({ category, total: answer.total }),
      );
    }
  }, [category]);
  return known !== null && known.category === category ? known.total : null;
}

/** What fits the latest search. An answer to an earlier one is let go. */
function useSearch(learn: (items: readonly QuestionPick[]) => void) {
  const [shown, setShown] = useState<Shown>(NOTHING);
  const [asking, setAsking] = useState<Asking>({ search: '', loading: true, failure: null });
  const turns = useRef(0);
  const find = useCallback(
    async (typed: string) => {
      const turn = (turns.current += 1);
      const search = typed.trim();
      setAsking({ search, loading: true, failure: null });
      const answer = await ask(search === '' ? {} : { search });
      if (turns.current !== turn) {
        return;
      }
      const isFound = answer.kind === 'found';
      setAsking({ search, loading: false, failure: isFound ? null : answer });
      if (isFound) {
        setShown(answer);
        learn(answer.items);
      }
    },
    [learn],
  );
  useEffect(() => void find(''), [find]);
  return { ...shown, ...asking, find };
}

/** The question bank, for choosing from it. */
export function useBank(chosen: readonly string[], category: string | null) {
  const { words, learn } = useWords(chosen);
  const { find, ...found } = useSearch(learn);
  return {
    ...found,
    words,
    inCategory: useCategoryCount(category),
    find: (search: string) => void find(search),
    retry: () => void find(found.search),
  };
}

export type Bank = ReturnType<typeof useBank>;
