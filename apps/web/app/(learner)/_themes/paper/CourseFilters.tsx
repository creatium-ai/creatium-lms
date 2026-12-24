import type { JSX } from 'react';
import type { CourseFilter, Shown } from '../../_courses/filter-rows';
import styles from './courses.module.css';

const CHOICES: readonly (readonly [Shown, string])[] = [
  ['all', 'All'],
  ['in_progress', 'In progress'],
  ['not_started', 'Not started'],
  ['completed', 'Done'],
];

const SEARCH = 'Search your courses';

interface CourseFiltersProps {
  filter: CourseFilter;
  onChange: (filter: CourseFilter) => void;
}

/** Which courses to show. On a phone the search is a round button until it is used. */
export function CourseFilters({ filter, onChange }: CourseFiltersProps): JSX.Element {
  return (
    <div className={styles.filters}>
      <div className={styles.tabs} role="group" aria-label="Show">
        {CHOICES.map(([shown, label]) => (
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
