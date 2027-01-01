'use client';

import { useEffect, useRef, useState } from 'react';

const fromAddress = () => new URLSearchParams(window.location.search).get('chapter');

function useHeading(id: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(id);
  useEffect(() => {
    if (previous.current !== id) {
      previous.current = id;
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [id]);
  return heading;
}

/** The chapter that the address names, or the first one where it names none of these. */
export function useChapterAddress<T extends { id: string }>(entries: readonly T[]) {
  const [id, setId] = useState(fromAddress);
  const at = Math.max(
    0,
    entries.findIndex((entry) => entry.id === id),
  );
  const current = entries[at]!;
  const heading = useHeading(current.id);
  const open = (next: string) => {
    if (next === current.id) {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('chapter', next);
    url.hash = '';
    window.history.pushState(null, '', url);
    setId(next);
  };

  // The router can render during popstate. Keep listening through that render.
  useEffect(() => {
    const back = () => setId(fromAddress());
    window.addEventListener('popstate', back, true);
    return () => window.removeEventListener('popstate', back, true);
  }, []);
  return { at, current, heading, open };
}
