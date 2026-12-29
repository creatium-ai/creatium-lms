import { useEffect, useState, type JSX } from 'react';
import { enrolPath } from '../(shell)/courses/_course/LiveScreen';
import { publishPath } from '../(shell)/courses/_course/model';
import { unassignedAction, type Unassigned as Found } from './actions';
import { UNASSIGNED as C } from './copy';
import * as R from './ready-styles';

/** Asked of the server each time the page is shown: people may have been enrolled since. */
function useUnassigned(organisationId: string, course: string): Found | null {
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    let isShown = true;
    const ask = async () => {
      const answer = await unassignedAction(organisationId, course);
      if (isShown) {
        setFound(answer);
      }
    };
    // Without an answer nothing is said.
    ask().catch(() => undefined);
    return () => {
      isShown = false;
    };
  }, [organisationId, course]);
  return found;
}

/** Says that nobody has the course of setup yet, with the way to change that. */
export function Unassigned(props: { organisationId: string; course: string }): JSX.Element {
  const { organisationId, course } = props;
  const found = useUnassigned(organisationId, course);
  const href = found === 'draft' ? publishPath(course) : enrolPath(course);
  return (
    <R.Unassigned role="status">
      {found ? (
        <>
          <span>{C[found].said}</span>
          <R.Other href={href}>{C[found].way}</R.Other>
        </>
      ) : null}
    </R.Unassigned>
  );
}
