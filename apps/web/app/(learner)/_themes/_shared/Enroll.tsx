import type { JSX } from 'react';
import { ENROLL, type ShownOffer } from '../../_courses/offers';
import { JoinCourse } from './JoinCode';
import styles from './enroll.module.css';

export interface EnrollProps {
  offer: ShownOffer;
  onEnroll: (id: string, button: HTMLElement) => void;
  /** Left out: the small button of a card. */
  className?: string;
}

/** Adds the course to the person's own. It keeps the focus while it waits for the answer. */
export function EnrollButton({ offer, onEnroll, className }: EnrollProps): JSX.Element | null {
  const { id, title, state, needsCode } = offer;
  const isWaiting = state === 'waiting';
  const look = className ?? styles.enroll;
  if (needsCode) {
    return <JoinCourse course={{ id, title }} className={look} />;
  }
  return state === 'unavailable' ? null : (
    <button
      type="button"
      {...{ [ENROLL]: true }}
      className={look}
      aria-disabled={isWaiting || undefined}
      aria-label={`${isWaiting ? 'Enrolling' : 'Enroll'} in ${title}`}
      onClick={({ currentTarget }) => onEnroll(id, currentTarget)}
    >
      {isWaiting ? 'Enrolling…' : 'Enroll'}
    </button>
  );
}

/** Why the person is not enrolled. A narrow card has room for the end of it only. */
export function EnrollNote({ state }: Pick<ShownOffer, 'state'>): JSX.Element | null {
  if (state === 'unavailable') {
    return (
      <span className={styles.note} role="status" tabIndex={-1}>
        No longer available
      </span>
    );
  }
  return state === 'failed' ? (
    <span className={styles.note} role="alert">
      <span className={styles.what}>Couldn’t enroll. </span>Try again.
    </span>
  ) : null;
}
