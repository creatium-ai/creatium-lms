import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, type JSX } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { Shown } from '../../_courses/filter-rows';
import type { CourseFiltersProps } from '../paper/list-parts';
import styles from './courses.module.css';
import { CourseSearch, FIND, PHONE, SEARCH } from './CourseSearch';
import { CourseTabs } from './CourseTabs';

const CHOICES: readonly (readonly [Shown, string])[] = [
  ['all', 'All'],
  ['in_progress', 'In progress'],
  ['not_started', 'Not started'],
  ['completed', 'Completed'],
];
const WITH_OFFERS = [...CHOICES, ['not_enrolled', 'Not enrolled'] as const];

const WIDE_SEARCH = 'Search your courses';

/** Once they leave the search, Back returns to the course they opened and not to the search. */
function forgetFind(): void {
  const { hash, pathname, search } = window.location;
  if (hash === FIND) {
    window.history.replaceState(window.history.state, '', pathname + search);
  }
}

/** Which courses to show. On a phone the search stands above the choices. */
export function CourseFilters(props: CourseFiltersProps): JSX.Element {
  const { filter, onChange, search, hasOffers } = props;
  const phone = useMediaQuery(PHONE);
  useEffect(() => {
    if (window.location.hash === FIND) {
      search?.current?.focus();
    }
  }, [search]);
  const label = phone ? SEARCH : WIDE_SEARCH;
  return (
    <div className={styles.filters}>
      <VisuallyHidden as="h2">Your courses</VisuallyHidden>
      <CourseTabs
        choices={hasOffers ? WITH_OFFERS : CHOICES}
        shown={filter.shown}
        onShow={(shown) => onChange({ ...filter, shown })}
      />
      <CourseSearch
        ref={search}
        id={FIND.slice(1)}
        aria-label={label}
        placeholder={label}
        value={filter.query}
        onBlur={forgetFind}
        onChange={({ target }) => onChange({ ...filter, query: target.value })}
      />
    </div>
  );
}
