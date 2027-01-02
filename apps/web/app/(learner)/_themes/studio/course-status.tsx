import type { JSX } from 'react';
import { AccessLine } from '../../_courses/AccessLine';
import { addedText, type CourseRow } from '../../_courses/course-row';
import { LocalDate } from '../../_courses/LocalDate';
import type { PathDue } from '../../_courses/path-groups';
import { NextDay } from '../../_learning/LockReason';
import { longDay } from '../../_learning/model';

/** Finished once, also when a lesson was added since. */
const wasFinished = ({ state, added }: CourseRow): boolean => state === 'completed' || added > 0;

function State({ row }: { row: CourseRow }): JSX.Element {
  if (wasFinished(row)) {
    return <>Completed {row.completedAt === null ? null : <LocalDate iso={row.completedAt} />}</>;
  }
  return <>{row.state === 'in_progress' ? `In progress · ${row.percent}%` : 'Not started'}</>;
}

/** The day something has to be done, and that the day has passed: the server says so. */
export function Due({ due: { at, overdue } }: { due: PathDue }): JSX.Element {
  return (
    <>
      <span>Due {longDay(at)}</span>
      {overdue ? <strong>Overdue</strong> : null}
    </>
  );
}

interface CourseStatusProps {
  row: CourseRow;
  due?: PathDue;
  /** When its next lesson opens, while everything left to do is still closed. */
  opensAt?: string;
}

/** What a course is, how far the learner is, and when it is due: every word is the server's. */
export function CourseStatus({ row, due, opensAt }: CourseStatusProps): JSX.Element {
  const facts = [row.kind, row.duration].filter(Boolean).join(' · ');
  return (
    <>
      {facts === '' ? null : <span>{facts}</span>}
      <span>
        <State row={row} />
      </span>
      {opensAt ? (
        <span>
          <NextDay iso={opensAt} />
        </span>
      ) : null}
      {row.added > 0 ? <strong>{addedText(row.added)}</strong> : null}
      {due === undefined || wasFinished(row) ? null : <Due due={due} />}
      <AccessLine access={row.access} />
      {row.href === null ? <span>No longer available</span> : null}
    </>
  );
}
