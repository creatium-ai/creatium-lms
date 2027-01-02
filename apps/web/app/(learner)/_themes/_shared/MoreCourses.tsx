import { useEffect, useRef, type JSX } from 'react';
import type { ListPages } from '../../_courses/use-list-pages';
import { useLook } from './look';

interface MoreCoursesProps {
  pages: ListPages<unknown>;
  more: (button: HTMLButtonElement) => void;
}

/** The next page of the list, when there is one, or what went wrong with it. */
export function MoreCourses({ pages, more }: MoreCoursesProps): JSX.Element | null {
  const { courses: styles, ui } = useLook();
  const failed = pages.status === 'failed';
  const button = useRef<HTMLButtonElement>(null);
  const pager = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The warning can push the button behind phone navigation. Keep it visible
    // unless the learner scrolled back to earlier courses without moving focus.
    if (
      failed &&
      button.current === document.activeElement &&
      pager.current &&
      pager.current.getBoundingClientRect().top < window.innerHeight
    ) {
      button.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [failed]);
  if (!failed && pages.cursor === null) {
    return null;
  }
  // Keep the retry button mounted while it loads, so it retains keyboard focus.
  return (
    <div ref={pager} className={styles.more} role={failed ? 'alert' : undefined}>
      {failed ? <p>More courses could not load.</p> : null}
      <button
        ref={button}
        type="button"
        data-more-courses=""
        className={ui.button}
        aria-busy={failed ? undefined : pages.status === 'loading'}
        onClick={(event) => more(event.currentTarget)}
      >
        {failed ? 'Try again' : 'Show more courses'}
      </button>
    </div>
  );
}
