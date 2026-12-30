import type { ComponentProps, JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { useKeptCourse } from '../../_courses/use-kept-course';
import { MY_COURSES_PATH } from '../../_ui/routes';
import styles from './search.module.css';

export const PHONE = '(width < 700px)';
export const SEARCH = 'Search courses';
/** Ends the address of the list when it opens with the search ready to type in. */
export const FIND = '#find';

const Glass = (): JSX.Element => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M17 11a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-1.5 4.5 4 4" />
  </svg>
);

export function CourseSearch(props: ComponentProps<'input'>): JSX.Element {
  return (
    <div className={styles.field}>
      <Glass />
      <input className={styles.find} type="search" placeholder={SEARCH} {...props} />
    </div>
  );
}

/** At the top of the home on a phone: the way to the search of the list. */
export function SearchLink(): JSX.Element {
  const withCourse = useKeptCourse();
  return (
    <ShellLink
      className={styles.link}
      href={withCourse(MY_COURSES_PATH) + FIND}
      aria-label={SEARCH}
    >
      <Glass />
    </ShellLink>
  );
}
