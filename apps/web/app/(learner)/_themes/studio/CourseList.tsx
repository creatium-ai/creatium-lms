import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import type { CourseRow } from '../../_courses/course-row';
import type { ShownOffer } from '../../_courses/offers';
import type { PathDue } from '../../_courses/path-groups';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { EnrollButton, EnrollNote, type EnrollProps } from '../_shared/Enroll';
import { CourseStatus } from './course-status';
import styles from './courses.module.css';
import ui from './ui.module.css';

interface RowProps {
  row: CourseRow;
  due?: PathDue;
  onMakeActive: () => void;
}

function Summary({ row, due }: Omit<RowProps, 'onMakeActive'>): JSX.Element {
  return (
    <span className={ui.text}>
      <b>{row.title}</b>
      <span className={styles.status}>
        <CourseStatus row={row} due={due} />
      </span>
    </span>
  );
}

export function MakeActive({ row, onMakeActive }: Omit<RowProps, 'due'>): JSX.Element | null {
  return row.state === 'completed' || row.access?.ended ? null : (
    <button
      type="button"
      className={`${ui.button} ${styles.pick}`}
      aria-label={`Make active: ${row.title}`}
      onClick={onMakeActive}
    >
      Make active
    </button>
  );
}

/** A course that was taken offline stays listed, because it was completed, but it does not open. */
function Row(props: RowProps): JSX.Element {
  const { row, due, onMakeActive } = props;
  return (
    <li className={`${ui.row} ${styles.row}`} data-course={row.key}>
      {row.href === null ? (
        <span className={styles.open}>
          <Summary row={row} />
        </span>
      ) : (
        <ShellLink className={styles.open} href={row.href}>
          <Summary row={row} due={due} />
        </ShellLink>
      )}
      <MakeActive row={row} onMakeActive={onMakeActive} />
    </li>
  );
}

/** A course the person is not enrolled in, with the way in where others have "Make active". */
function Offer(props: EnrollProps): JSX.Element {
  const { id, title, state, way } = props.offer;
  return (
    <li className={`${ui.row} ${styles.row}`} data-course={id}>
      <span className={styles.open}>
        <span className={ui.text}>
          <b>{title}</b>
          {state === null || state === 'waiting' ? null : <EnrollNote state={state} way={way} />}
        </span>
      </span>
      <EnrollButton {...props} className={`${ui.button} ${styles.pick}`} />
    </li>
  );
}

interface CourseListProps {
  rows: readonly CourseRow[];
  offers: readonly ShownOffer[];
  onEnroll: EnrollProps['onEnroll'];
  dueOf: (row: CourseRow) => PathDue | undefined;
  onMakeActive: (row: CourseRow) => void;
}

export function CourseList(props: CourseListProps): JSX.Element {
  const { rows, offers, onEnroll, dueOf, onMakeActive } = props;
  const rowOf = (row: CourseRow) => (
    <Row key={row.key} row={row} due={dueOf(row)} onMakeActive={() => onMakeActive(row)} />
  );
  return (
    <ul className={`${ui.rows} ${styles.rows}`} aria-label={MY_COURSES_TITLE}>
      {rows.map(rowOf)}
      {offers.map((offer) =>
        offer.row === null ? (
          <Offer key={offer.id} offer={offer} onEnroll={onEnroll} />
        ) : (
          rowOf(offer.row)
        ),
      )}
    </ul>
  );
}
