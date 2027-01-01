import { useState, type JSX } from 'react';
import { ENROLL, isAsking, type ShownOffer, type WayNow } from '../../_courses/offers';
import { JoinCourse } from './JoinCode';
import styles from './enroll.module.css';

export interface EnrollProps {
  offer: ShownOffer;
  onEnroll: (id: string, button: HTMLElement) => void;
  /** Left out: the small button of a card. */
  className?: string;
}

interface Words {
  word: string;
  /** What a screen reader says, before the name of the course. */
  label: string;
  /** While the answer is on its way. */
  busy: string;
  /** Said once more before the person loses their turn. */
  sure?: string;
  sureLabel?: string;
}

const OPEN: Words = { word: 'Enroll', label: 'Enroll in', busy: 'Enrolling' };
const WORDS: Record<Exclude<WayNow, 'code'>, Words> = {
  open: OPEN,
  ask: { word: 'Ask to join', label: 'Ask to join', busy: 'Asking' },
  waitlist: { word: 'Join the waitlist', label: 'Join the waitlist for', busy: 'Joining' },
  requested: {
    word: 'Requested',
    label: 'Requested. Take back the request for',
    busy: 'Taking back',
    sure: 'Take back?',
    sureLabel: 'Press again to take back the request for',
  },
  waitlisted: {
    word: 'On the waitlist',
    label: 'On the waitlist. Leave the waitlist for',
    busy: 'Leaving',
    sure: 'Leave?',
    sureLabel: 'Press again to leave the waitlist for',
  },
};

function wordsOf({ way, state }: ShownOffer, isSure: boolean): [word: string, label: string] {
  const words = way && way !== 'code' ? WORDS[way] : OPEN;
  const { word, label, busy, sure = word, sureLabel = label } = words;
  if (state === 'waiting') {
    return [`${busy}…`, way && way !== 'open' ? `${busy}:` : 'Enrolling in'];
  }
  return isSure ? [sure, sureLabel] : [word, label];
}

/** The way into the course, or what became of it. It keeps the focus while it waits. */
export function EnrollButton({ offer, onEnroll, className }: EnrollProps): JSX.Element | null {
  const { id, title, state, needsCode, way = needsCode && 'code' } = offer;
  const [asked, setAsked] = useState<WayNow | null>(null);
  const isWaiting = state === 'waiting';
  const isSure = isAsking(way) && asked === way;
  const [word, label] = wordsOf(offer, isSure);
  const press = (button: HTMLElement) => {
    // Somebody who asked or waits would lose their turn with one wrong touch.
    if (isAsking(way) && !isSure && !isWaiting) {
      setAsked(way ?? null);
      return;
    }
    setAsked(null);
    onEnroll(id, button);
  };
  const look = className ?? styles.enroll;
  if (way === 'code') {
    return <JoinCourse course={{ id, title }} className={look} />;
  }
  return state === 'unavailable' ? null : (
    <button
      type="button"
      {...{ [ENROLL]: true }}
      className={look}
      data-asking={isAsking(way) || undefined}
      aria-disabled={isWaiting || undefined}
      aria-label={`${label} ${title}`}
      onBlur={() => setAsked(null)}
      onClick={({ currentTarget }) => press(currentTarget)}
    >
      {word}
    </button>
  );
}

/** Why the person is not enrolled. A narrow card has room for the end of it only. */
export function EnrollNote({ state, way }: Pick<ShownOffer, 'state' | 'way'>): JSX.Element | null {
  if (state === 'unavailable') {
    return (
      <span className={styles.note} role="status" tabIndex={-1}>
        No longer available
      </span>
    );
  }
  return state === 'failed' ? (
    <span className={styles.note} role="alert">
      <span className={styles.what}>{way ? 'That didn’t work. ' : 'Couldn’t enroll. '}</span>Try
      again.
    </span>
  ) : null;
}
