'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';
import { isFocusLost } from '../../../_ui/focus-lost';

/** The page's own address with a position in the list, keeping what else the address holds. */
export function pageHref(base: string, after: string | null): string {
  const [path = base, query] = base.split('?');
  const params = new URLSearchParams(query);
  if (after !== null) {
    params.set('after', after);
  }
  return params.size === 0 ? path : `${path}?${params}`;
}

/** Paging that keeps the place on the page and moves focus to the new learners. */
export function usePages(base: string, after: string | null) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const paged = useRef<{ origin: Element | null } | null>(null);
  useEffect(() => {
    const asked = paged.current;
    paged.current = null;
    if (asked && (isFocusLost() || document.activeElement === asked.origin)) {
      list.current?.focus();
    }
  }, [base, after]);
  const go = (to: string | null) => {
    paged.current = { origin: document.activeElement };
    start(() => router.push(pageHref(base, to), { scroll: false }));
  };
  /** Another list at this address. `leave`: what was pressed goes away, so the list takes focus. */
  const open = (href: string, { leave = false } = {}) => {
    paged.current = leave ? { origin: document.activeElement } : null;
    start(() => router.push(href, { scroll: false }));
  };
  return { pending, list, go, open };
}
