import type { JSX } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import { AccessLine } from '../../_courses/AccessLine';
import { addedText, type CourseRow } from '../../_courses/course-row';
import { LocalDate } from '../../_courses/LocalDate';
import type { PathDue } from '../../_courses/path-groups';
import { longDay } from '../../_learning/model';

/** The day something has to be done, and that the day has passed: the server says so. */
export function Due({ due: { at, overdue } }: { due: PathDue }): JSX.Element {
  return (
    <>
      <span>due {longDay(at)}</span>
      {overdue ? <strong data-late>overdue</strong> : null}
    </>
  );
}

function Completed({ row }: { row: CourseRow }): JSX.Element {
  return (
    <span>Completed {row.completedAt === null ? null : <LocalDate iso={row.completedAt} />}</span>
  );
}

/** A course in one quiet line, every word the server's. A bar and a number say how far it is. */
export function CourseStatus({ row, due }: { row: CourseRow; due?: PathDue }): JSX.Element {
  if (row.state === 'completed' || row.added > 0) {
    return (
      <>
        <Completed row={row} />
        {row.added > 0 ? <strong>{addedText(row.added)}</strong> : null}
        <AccessLine access={row.access} />
        {row.href === null ? <span>no longer available</span> : null}
      </>
    );
  }
  const state = row.state === 'in_progress' ? 'In progress' : 'Not started';
  const facts = [row.kind, row.duration].filter(Boolean);
  return (
    <>
      {facts.length > 0 ? <VisuallyHidden>{state}</VisuallyHidden> : <span>{state}</span>}
      {facts.map((fact) => (
        <span key={fact}>{fact}</span>
      ))}
      {due === undefined ? null : <Due due={due} />}
      <AccessLine access={row.access} />
      {row.href === null ? <span>no longer available</span> : null}
    </>
  );
}
