import type { JSX } from 'react';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { CourseStatus } from './course-status';
import { CourseCard } from './CourseCard';
import styles from './courses.module.css';
import type { CourseListProps } from './list-parts';

/** A course that was taken offline stays listed, because it was completed, but it does not open. */
export function CourseList({ rows, dueOf, ...activity }: CourseListProps): JSX.Element {
  return (
    <ul className={styles.cards} aria-label={MY_COURSES_TITLE}>
      {rows.map((row) => (
        <CourseCard key={row.key} title={row.title} href={row.href} row={row} {...activity}>
          <CourseStatus row={row} due={dueOf(row)} />
        </CourseCard>
      ))}
    </ul>
  );
}
