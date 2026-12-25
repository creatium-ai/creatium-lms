import type { JSX, ReactNode } from 'react';
import type { HomeTotals } from '../../_home/model';
import { timeText } from './board';
import styles from './board.module.css';

/** Stands where a number would, and says why there is none. */
const NoNumber = ({ why }: { why: string }): JSX.Element => (
  <span className={styles.dash} role="img" aria-label={why} />
);

function Figure({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What all the person's courses add up to. */
export function BoardNumbers({ totals }: { totals: HomeTotals | null }): JSX.Element {
  const unread = <NoNumber why="Could not load" />;
  const time =
    totals === null
      ? unread
      : (timeText(totals.timeSpentSeconds) ?? <NoNumber why="No time recorded yet" />);
  return (
    <dl className={styles.numbers} aria-label="Summary">
      <Figure label="In progress">{totals?.inProgress ?? unread}</Figure>
      <Figure label="Completed">{totals?.finished ?? unread}</Figure>
      <Figure label="Due soon">{totals?.dueSoon ?? unread}</Figure>
      <Figure label="Time spent">{time}</Figure>
    </dl>
  );
}
