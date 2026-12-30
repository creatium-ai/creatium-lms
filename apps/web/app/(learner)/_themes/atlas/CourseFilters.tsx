import useMediaQuery from '@mui/material/useMediaQuery';
import { useSearchParams } from 'next/navigation';
import { useEffect, type JSX } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { Shown } from '../../_courses/filter-rows';
import type { CourseFiltersProps } from '../paper/list-parts';
import styles from './courses.module.css';
import { CourseSearch, PHONE, QUERY, SEARCH } from './CourseSearch';
import { CourseTabs } from './CourseTabs';

const CHOICES: readonly (readonly [Shown, string])[] = [
  ['all', 'All'],
  ['in_progress', 'In progress'],
  ['not_started', 'Not started'],
  ['completed', 'Completed'],
];

const WIDE_SEARCH = 'Search your courses';

/** Which courses to show. On a phone the search stands above the choices. */
export function CourseFilters({ filter, onChange, search }: CourseFiltersProps): JSX.Element {
  const phone = useMediaQuery(PHONE);
  const query = useSearchParams()?.get(QUERY) ?? '';
  useEffect(() => {
    if (window.matchMedia?.(PHONE).matches) {
      onChange({ shown: 'all', query });
    }
  }, [onChange, query]);
  const label = phone ? SEARCH : WIDE_SEARCH;
  return (
    <div className={styles.filters}>
      <VisuallyHidden as="h2">Your courses</VisuallyHidden>
      <CourseTabs
        choices={CHOICES}
        shown={filter.shown}
        onShow={(shown) => onChange({ ...filter, shown })}
      />
      <CourseSearch
        ref={search}
        aria-label={label}
        placeholder={label}
        value={filter.query}
        onChange={({ target }) => onChange({ ...filter, query: target.value })}
      />
    </div>
  );
}
