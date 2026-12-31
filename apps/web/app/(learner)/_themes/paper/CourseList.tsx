import type { JSX } from 'react';
import type { CourseRow } from '../../_courses/course-row';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { CourseStatus } from './course-status';
import { CourseCard } from './CourseCard';
import styles from './courses.module.css';
import type { CourseListProps } from './list-parts';
import { OfferCard } from './OfferCard';

/** A course that was taken offline stays listed, because it was completed, but it does not open. */
export function CourseList(props: CourseListProps): JSX.Element {
  const { rows, offers, onEnroll, dueOf, ...activity } = props;
  const cardOf = (row: CourseRow) => (
    <CourseCard key={row.key} title={row.title} href={row.href} row={row} {...activity}>
      <CourseStatus row={row} due={dueOf(row)} />
    </CourseCard>
  );
  return (
    <ul className={styles.cards} aria-label={MY_COURSES_TITLE}>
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
