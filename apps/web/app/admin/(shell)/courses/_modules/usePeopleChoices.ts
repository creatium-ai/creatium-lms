'use client';

import { useEffect, useState } from 'react';
import type { PeopleChoices } from './people';
import { peopleChoicesAction } from './people-action';

export type PeopleView = PeopleChoices | 'loading' | 'lost';

/** The groups and fields an author can choose from, asked for once somebody wants to. */
export function usePeopleChoices(isWanted: boolean): { view: PeopleView; retry: () => void } {
  const [view, setView] = useState<PeopleView>('loading');
  const isAsked = isWanted && view === 'loading';
  useEffect(() => {
    if (!isAsked) {
      return undefined;
    }
    let isCurrent = true;
    void peopleChoicesAction()
      .catch(() => null)
      .then((answer) => {
        if (isCurrent) {
          setView(answer ?? 'lost');
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [isAsked]);
  return { view, retry: () => setView('loading') };
}
