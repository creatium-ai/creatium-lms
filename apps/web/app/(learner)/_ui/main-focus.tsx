'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, type JSX, type MouseEvent, type RefObject } from 'react';
import { MAIN_ID } from './routes';

const focusMain = (options?: FocusOptions): void =>
  document.getElementById(MAIN_ID)?.focus(options);

/** The page that Back or Forward just led to: the browser puts it where it was. */
function useReturnedTo(): RefObject<string | null> {
  const returnedTo = useRef<string | null>(null);
  useEffect(() => {
    const note = (): void => {
      returnedTo.current = window.location.pathname;
    };
    window.addEventListener('popstate', note);
    return () => window.removeEventListener('popstate', note);
  }, []);
  return returnedTo;
}

/**
 * After a page change, starts keyboard and screen-reader users at the new page's content, and
 * everyone at its top. Next leaves a page that was scrolled by less than the header where it is.
 */
export function useFocusMainOnNavigate(): void {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const returnedTo = useReturnedTo();
  useEffect(() => {
    if (previous.current !== pathname) {
      previous.current = pathname;
      // A page that opens at one of its fields has put the focus there already.
      if (
        window.location.hash === '' ||
        window.location.hash !== `#${document.activeElement?.id}`
      ) {
        // Back keeps its place in the page, so it returns to the same row.
        focusMain({ preventScroll: true });
      }
      if (returnedTo.current !== pathname && window.location.hash === '') {
        window.scrollTo(0, 0);
      }
      returnedTo.current = null;
    }
  }, [pathname, returnedTo]);
}

/** The first link of every page. A theme only says how it looks. */
export function SkipLink({ className }: { className?: string }): JSX.Element {
  const skip = (event: MouseEvent): void => {
    event.preventDefault();
    focusMain();
  };
  return (
    <a className={className} href={`#${MAIN_ID}`} onClick={skip}>
      Skip to content
    </a>
  );
}
