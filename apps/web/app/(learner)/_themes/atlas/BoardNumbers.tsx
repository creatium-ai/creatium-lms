import type { JSX, ReactNode } from 'react';
import type { HomeTotals } from '../../_home/model';
import { timeText } from './board';
import styles from './board.module.css';

/** Stands where a number would when the numbers did not come. */
const Unread = (): JSX.Element => (
  <span className={styles.dash} role="img" aria-label="Could not load" />
);

function Figure({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** The time they spent. Many courses record none: then what still waits stands here. */
function LastFigure({ totals }: { totals: HomeTotals | null }): JSX.Element {
  const time = totals === null ? null : timeText(totals.timeSpentSeconds);
  return time === null ? (
    <Figure label="Not started">{totals?.notStarted ?? <Unread />}</Figure>
  ) : (
    <Figure label="Time spent">{time}</Figure>
  );
}

/** What all the person's courses add up to. */
export function BoardNumbers({ totals }: { totals: HomeTotals | null }): JSX.Element {
  return (
    <dl className={styles.numbers} aria-label="Summary">
      <Figure label="In progress">{totals?.inProgress ?? <Unread />}</Figure>
      <Figure label="Completed">{totals?.finished ?? <Unread />}</Figure>
      <Figure label="Due soon">{totals?.dueSoon ?? <Unread />}</Figure>
      <LastFigure totals={totals} />
    </dl>
  );
}
