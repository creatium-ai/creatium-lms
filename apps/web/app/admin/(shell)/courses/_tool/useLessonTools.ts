'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { isPageOld } from '../../../../_update/old-page';
import type { LessonTools } from './load';
import { lessonToolsAction } from './tools-action';

const LOST: LessonTools = { kind: 'problem', problem: { kind: 'unavailable', reason: 'network' } };

/** The tools a lesson can open, asked for each time that is wanted: one may be new in Settings. */
export function useLessonTools(isWanted: boolean) {
  const [view, setView] = useState<LessonTools | null>(null);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = turn.current + 1;
    turn.current = mine;
    setView(null);
    const answer = await lessonToolsAction().catch(() => LOST);
    if (turn.current === mine) {
      setView(answer);
    }
  }, []);
  useEffect(() => {
    if (isWanted) {
      void load();
    }
  }, [isWanted, load]);
  const isNone = view?.kind === 'none';
  useEffect(() => {
    if (!isWanted || !isNone) {
      return undefined;
    }
    // Back from Settings, in the other tab: there may be one now.
    const lookAgain = () => {
      if (!isPageOld()) {
        void load();
      }
    };
    window.addEventListener('focus', lookAgain);
    return () => window.removeEventListener('focus', lookAgain);
  }, [isWanted, isNone, load]);
  return { view, retry: () => void load() };
}
