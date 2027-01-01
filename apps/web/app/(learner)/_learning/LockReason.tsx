import type { JSX } from 'react';
import { OpeningDay } from '../../_ui/OpeningDay';
import { nextOpening, type Course, type CourseItem } from './model';

type Waiting = Pick<CourseItem, 'opensAfter' | 'condition' | 'opensAt' | 'ownDay'>;

/** What opens a lesson that is closed: a day, a rule, or the lesson before it. */
export function LockReason({ item }: { item: Waiting }): JSX.Element {
  const { opensAfter, condition, opensAt, ownDay } = item;
  if (opensAt) {
    return (
      <>
        {ownDay ? 'Opens' : 'Opens after'} <OpeningDay iso={opensAt} />
      </>
    );
  }
  return <>{condition ?? `Opens after ${opensAfter}`}</>;
}

export const NextDay = ({ iso }: { iso: string }): JSX.Element => (
  <>
    Next lesson opens <OpeningDay iso={iso} />
  </>
);

/** In place of the button of a course, while everything left to do in it is still closed. */
export function NextOpening({ course }: { course: Course }): JSX.Element | null {
  const opensAt = nextOpening(course);
  return opensAt ? (
    <p>
      <NextDay iso={opensAt} />
    </p>
  ) : null;
}
