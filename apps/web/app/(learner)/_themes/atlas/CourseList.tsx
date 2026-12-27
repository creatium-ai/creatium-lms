import type { JSX } from 'react';
import { dueOfRow } from '../../_courses/path-groups';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import type { CourseListProps, StepProps } from '../paper/list-parts';
import cards from './board-courses.module.css';
import { CourseCard } from './CourseCard';

/** A course that was taken offline stays listed, because it was completed, but it does not open. */
export function CourseList({ rows, dueOf, ...activity }: CourseListProps): JSX.Element {
  return (
    <ul className={cards.cards} aria-label={MY_COURSES_TITLE}>
      {rows.map((row) => (
        <CourseCard
          key={row.key}
          title={row.title}
          href={row.href}
          row={row}
          due={dueOf(row)}
          {...activity}
        />
      ))}
    </ul>
  );
}

/** A course in a learning path. The date of the path stands under the name of the path. */
export const PathCourse = ({ step, ...activity }: StepProps): JSX.Element => (
  <CourseCard
    {...step}
    due={step.row === null ? undefined : dueOfRow([], step.row)}
    {...activity}
  />
);
