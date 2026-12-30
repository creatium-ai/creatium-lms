import type { ComponentProps, JSX } from 'react';
import { MY_COURSES_PATH } from '../../_ui/routes';
import styles from './search.module.css';

export const PHONE = '(width < 700px)';
export const QUERY = 'q';
export const SEARCH = 'Search courses';

export function CourseSearch(props: ComponentProps<'input'>): JSX.Element {
  return (
    <div className={styles.field}>
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M17 11a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-1.5 4.5 4 4" />
      </svg>
      <input className={styles.find} type="search" placeholder={SEARCH} {...props} />
    </div>
  );
}

export function HomeSearch(): JSX.Element {
  return (
    <form className={styles.home} role="search" method="get" action={MY_COURSES_PATH}>
      <CourseSearch name={QUERY} aria-label={SEARCH} />
    </form>
  );
}
