import type { JSX } from 'react';
import type { CourseRow } from '../../_courses/course-row';
import type { PathDue } from '../../_courses/path-groups';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { CourseStatus } from './course-status';
import { CourseCard, type Activity } from './CourseCard';
import styles from './courses.module.css';

interface CourseListProps extends Activity {
  rows: readonly CourseRow[];
  dueOf: (row: CourseRow) => PathDue | undefined;
}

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
