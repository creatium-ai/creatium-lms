import type { JSX } from 'react';
import { longDay } from '../_learning/model';
import type { PathDue } from './path-groups';

/** The day something has to be done, and that the day has passed. */
export function DueDay({ due: { at, overdue } }: { due: PathDue }): JSX.Element {
  return (
    <>
      Due {longDay(at)}
      {overdue ? (
        <>
          {' · '}
          <strong>Overdue</strong>
        </>
      ) : null}
    </>
  );
}

/** The same after other facts on their line. Nothing without a date. */
export const AndDueDay = ({ due }: { due: PathDue | null }): JSX.Element | null =>
  due === null ? null : (
    <>
      {' · '}
      <DueDay due={due} />
    </>
  );
