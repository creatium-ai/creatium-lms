import type { JSX } from 'react';
import type { Shown } from '../../_courses/filter-rows';
import styles from './courses.module.css';
import type { CourseFiltersProps } from './list-parts';

const CHOICES: readonly (readonly [Shown, string])[] = [
  ['all', 'All'],
  ['in_progress', 'In progress'],
  ['not_started', 'Not started'],
  ['completed', 'Done'],
];
const WITH_OFFERS = [...CHOICES, ['not_enrolled', 'Not enrolled'] as const];

const SEARCH = 'Search your courses';

/** Which courses to show. On a phone the search is a round button until it is used. */
export function CourseFilters(props: CourseFiltersProps): JSX.Element {
  const { filter, onChange, search, hasOffers } = props;
  return (
    <div className={styles.filters}>
      <div className={styles.tabs} role="group" aria-label="Show">
        {(hasOffers ? WITH_OFFERS : CHOICES).map(([shown, label]) => (
          <button
            key={shown}
            type="button"
            aria-pressed={filter.shown === shown}
            onClick={() => onChange({ ...filter, shown })}
          >
            {label}
          </button>
        ))}
      </div>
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
