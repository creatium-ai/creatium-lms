'use client';

import { useEffect, useState } from 'react';
import type { ShellGroup } from '../_ui/shell-model';
import { searchAction } from './actions';
import { findPages } from './pages';
import { MIN_SEARCH, type HitGroup } from './types';

const PAUSE_MS = 250;

export interface Shown {
  /** What these were found for. */
  text: string;
  groups: readonly HitGroup[];
  failed: boolean;
}

const NOTHING: Shown = { text: '', groups: [], failed: false };

async function find(menu: readonly ShellGroup[], text: string): Promise<Shown> {
  const answer = await searchAction(text).catch(() => null);
  const groups = [findPages(menu, text), ...(answer ?? [])];
  return {
    text,
    groups: groups.filter(({ hits }) => hits.length > 0),
    failed: answer === null || answer.some(({ failed }) => failed),
  };
}

/** What was found for the words typed last, once the person stops typing. */
export function useSearch(menu: readonly ShellGroup[]) {
  const [typed, type] = useState('');
  const [tries, setTries] = useState(0);
  const [shown, show] = useState(NOTHING);
  const text = typed.trim();
  const isAsked = text.length >= MIN_SEARCH;
  useEffect(() => {
    if (!isAsked) {
      show(NOTHING);
      return undefined;
    }
    let isCurrent = true;
    const pause = setTimeout(() => {
      void find(menu, text).then((found) => isCurrent && show(found));
    }, PAUSE_MS);
    return () => {
      // They typed on, or left: this answer is to a question nobody asks anymore.
      isCurrent = false;
      clearTimeout(pause);
    };
  }, [menu, text, isAsked, tries]);
  return {
    typed,
    type,
    shown,
    isSearching: isAsked && shown.text !== text,
    again: () => setTries((count) => count + 1),
  };
}
