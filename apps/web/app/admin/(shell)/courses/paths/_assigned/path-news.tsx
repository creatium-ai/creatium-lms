'use client';

import { createContext, useContext, useState, type JSX, type ReactNode } from 'react';
import type { SectionMessage } from '../../_course/section-parts';

/** Where on the path's page a change is made, so its answer is shown there. */
type Place = 'top' | 'assigned';

interface Told {
  place: Place;
  message: SectionMessage;
}

type News = readonly [Told | null, (told: Told | null) => void];

const NewsContext = createContext<News | null>(null);

/** One answer at a time for the whole page: the path can be given at its top and taken away below. */
export function PathNews({ children }: { children: ReactNode }): JSX.Element {
  const news = useState<Told | null>(null);
  return <NewsContext.Provider value={news}>{children}</NewsContext.Provider>;
}

/** What to say at one place, and the way to say it, which takes the place of any older answer. */
export function usePathNews(place: Place) {
  const own = useState<Told | null>(null);
  const [told, tell] = useContext(NewsContext) ?? own;
  const say = (message: SectionMessage | null): void => tell(message && { place, message });
  return { message: told?.place === place ? told.message : null, say };
}
