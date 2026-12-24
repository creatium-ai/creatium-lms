import type { JSX } from 'react';
import type { CoursePages } from '../../_courses/use-course-pages';
import { useLook } from './look';

interface MoreCoursesProps {
  pages: CoursePages;
  more: () => void;
}

/** The next page of the list, when there is one, or what went wrong with it. */
export function MoreCourses({ pages, more }: MoreCoursesProps): JSX.Element | null {
  const { courses: styles, ui } = useLook();
  if (pages.status === 'failed') {
    return (
      <div className={styles.more} role="alert">
        <p>More courses could not load.</p>
        <button type="button" className={ui.button} onClick={more}>
          Try again
        </button>
      </div>
    );
  }
  return pages.cursor === null ? null : (
    <div className={styles.more}>
      <button
        type="button"
        className={ui.button}
        aria-busy={pages.status === 'loading'}
        onClick={more}
      >
        Show more courses
      </button>
    </div>
  );
}
