import type { JSX } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { Shown } from '../../_courses/filter-rows';
import type { CourseFiltersProps } from '../paper/list-parts';
import styles from './courses.module.css';
import { CourseTabs } from './CourseTabs';

const CHOICES: readonly (readonly [Shown, string])[] = [
  ['all', 'All'],
  ['in_progress', 'In progress'],
  ['not_started', 'Not started'],
  ['completed', 'Completed'],
];

const SEARCH = 'Search your courses';

/** Which courses to show. On a phone the search stands above the choices. */
export function CourseFilters({ filter, onChange, search }: CourseFiltersProps): JSX.Element {
  return (
    <div className={styles.filters}>
      <VisuallyHidden as="h2">Your courses</VisuallyHidden>
      <CourseTabs
        choices={CHOICES}
        shown={filter.shown}
        onShow={(shown) => onChange({ ...filter, shown })}
      />
      <input
        ref={search}
        type="search"
        className={styles.find}
        aria-label={SEARCH}
        placeholder={SEARCH}
        value={filter.query}
        onChange={({ target }) => onChange({ ...filter, query: target.value })}
      />
    </div>
  );
}
