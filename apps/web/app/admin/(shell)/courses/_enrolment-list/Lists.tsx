'use client';

import type { EnrolmentListCheckResponse, EnrolmentListRow } from '@open-lms/contracts';
import type { JSX } from 'react';
import { MoreLines } from '../../people/_import/MoreLines';
import * as S from '../../people/_import/styles';
import * as F from '../_assign-file/styles';
import * as A from '../_copy/assign-file';
import { countedReasons, NO_EMAIL } from '../_copy/assign-lines';
import * as C from '../_copy/enrolment-list';

/** Whom a line is about: as the LMS knows them, or what the file says when it knows nobody. */
function Who({ person, typed }: EnrolmentListRow): JSX.Element {
  const name = person?.displayName;
  const email = person?.email ?? typed.email;
  return (
    <S.Who>
      <b>{name ?? (email || NO_EMAIL)}</b>
      {name ? <span>{email}</span> : null}
    </S.Who>
  );
}

interface LineProps {
  format: EnrolmentListCheckResponse['format'];
  row: EnrolmentListRow;
}

/** The course and what is good to know, or why the line cannot be used. */
function What({ format, row }: LineProps): JSX.Element {
  const course = row.courseTitle ?? row.typed.course;
  if (row.outcome === 'refused') {
    return (
      <S.Who>
        <b>{C.reasonText(format, row)}</b>
        {course ? <span>{course}</span> : null}
      </S.Who>
    );
  }
  const same = C.SAME_NOTES[row.outcome];
  return (
    <S.Who>
      <b>{course}</b>
      {same ? <span>{same}</span> : null}
      {row.notes.map((note) => (
        <span key={note}>{C.NOTES[note]}</span>
      ))}
    </S.Who>
  );
}

interface ListProps {
  check: EnrolmentListCheckResponse;
  title: string;
  about?: string;
  outcomes: readonly EnrolmentListRow['outcome'][];
}

function List({ check, title, about, outcomes }: ListProps): JSX.Element | null {
  const { counts, format } = check;
  const total = outcomes.reduce((sum, outcome) => sum + counts[outcome], 0);
  const rows = check.rows.filter(({ outcome }) => outcomes.includes(outcome));
  const isRefused = outcomes.includes('refused');
  return total > 0 ? (
    <MoreLines
      title={A.withCount(title, total)}
      about={about}
      note={isRefused ? <S.Soft>{countedReasons(rows, C.REASONS_SHORT)}</S.Soft> : null}
      rows={rows}
      total={total}
      keyOf={({ line }) => line}
      lineOf={(row) => (
        <>
          <S.LineNumber>{C.placeLabel(format, row.line)}</S.LineNumber>
          <Who {...row} />
          <What format={format} row={row} />
        </>
      )}
    />
  ) : null;
}

/** What becomes of each line: first what has to be looked at, last what stays as it is. */
export const Lists = ({ check }: { check: EnrolmentListCheckResponse }): JSX.Element => (
  <F.Lists>
    <List check={check} title={C.REMOVES_TITLE} about={C.REMOVES_ABOUT} outcomes={['removes']} />
    <List check={check} title={A.REFUSED_TITLE} about={C.REFUSED_ABOUT} outcomes={['refused']} />
    <List check={check} title={C.STAYS_TITLE} about={C.STAYS_ABOUT} outcomes={['stays']} />
    <List check={check} title={C.RETURNS_TITLE} about={A.RETURNS_ABOUT} outcomes={['returns']} />
    <List check={check} title={A.saveTitle(check.counts.returns)} outcomes={['new', 'also']} />
    <List check={check} title={C.SAME_TITLE} outcomes={['existing', 'held', 'gone']} />
  </F.Lists>
);
