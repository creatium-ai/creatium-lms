import type { JSX } from 'react';
import type { CourseRow } from '../../_courses/course-row';
import { dueOfRow } from '../../_courses/path-groups';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import type { CourseListProps, StepProps } from '../paper/list-parts';
import cards from './board-courses.module.css';
import { CourseCard } from './CourseCard';
import { OfferCard } from './OfferCard';

/** A course that was taken offline stays listed, because it was completed, but it does not open. */
export function CourseList(props: CourseListProps): JSX.Element {
  const { rows, offers, onEnroll, dueOf, ...activity } = props;
  const cardOf = (row: CourseRow) => (
    <CourseCard
      key={row.key}
      title={row.title}
      href={row.href}
      row={row}
      due={dueOf(row)}
      {...activity}
    />
  );
  return (
    <ul className={cards.cards} aria-label={MY_COURSES_TITLE}>
      {rows.map(cardOf)}
      {offers.map((offer) =>
        offer.row === null ? (
          <OfferCard key={offer.id} offer={offer} onEnroll={onEnroll} />
        ) : (
          cardOf(offer.row)
        ),
      )}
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
