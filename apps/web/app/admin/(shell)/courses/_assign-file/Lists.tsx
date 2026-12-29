'use client';

import type { AssignFileCheckResponse, AssignFileRow } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { saveCsv } from '../../people/_import/csv-file';
import { MoreLines, type MoreLinesProps } from '../../people/_import/MoreLines';
import * as S from '../../people/_import/styles';
import { lineLabel } from '../../people/_copy/import';
import * as C from '../_copy/assign-file';
import * as L from '../_copy/assign-lines';
import { hasMarks, leftOutRows } from './left-out';
import * as A from './styles';

export const refusedRows = ({ rows }: AssignFileCheckResponse): AssignFileRow[] =>
  rows.filter(({ outcome }) => outcome === 'refused');

export interface GetLeftOutProps {
  check: AssignFileCheckResponse;
  label: string;
  /** What there is still to do, so it stands out. */
  main?: boolean;
}

export function GetLeftOut({ check, label, main }: GetLeftOutProps): JSX.Element {
  const save = (): void => saveCsv(C.LEFT_OUT_FILE, leftOutRows(refusedRows(check)));
  return (
    <Button variant={main ? 'primary' : 'secondary'} onClick={save}>
      {label}
    </Button>
  );
}

export const AboutMarks = (props: { check: AssignFileCheckResponse }): JSX.Element | null =>
  hasMarks(refusedRows(props.check)) ? <S.Soft>{C.MARKED}</S.Soft> : null;

/** Whom a line is about: as the LMS knows them, or what was typed when it knows nobody. */
function Who({ person, typed }: AssignFileRow): JSX.Element {
  const name = person?.displayName;
  const email = person?.email ?? typed.email;
  return (
    <S.Who>
      <b>{name ?? (email || L.NO_EMAIL)}</b>
      {name ? <span>{email}</span> : null}
    </S.Who>
  );
}

/** The course and its days, and what is good to know, or why the line cannot be used. */
function What({ row }: { row: AssignFileRow }): JSX.Element {
  const course = row.courseTitle ?? row.typed.course;
  if (row.outcome === 'refused') {
    const dates = L.typedDatesText(row);
    return (
      <S.Who>
        <b>{L.reasonText(row)}</b>
        {dates ? <span>{dates}</span> : null}
        {course ? <span>{course}</span> : null}
      </S.Who>
    );
  }
  const days = L.daysText(row);
  return (
    <S.Who>
      <b>{course}</b>
      {days ? <span>{days}</span> : null}
      {row.earlierDue ? <span>{L.earlierDueText(row.earlierDue)}</span> : null}
      {row.outcome === 'also' ? <span>{L.ALSO_NOTE}</span> : null}
      {row.notes.map((note) => (
        <span key={note}>{L.NOTES[note]}</span>
      ))}
    </S.Who>
  );
}

const lineOf = (row: AssignFileRow): JSX.Element => (
  <>
    <S.LineNumber>{lineLabel(row.line)}</S.LineNumber>
    <Who {...row} />
    <What row={row} />
  </>
);

type ListProps = Omit<MoreLinesProps<AssignFileRow>, 'keyOf' | 'lineOf'>;
const List = ({ title, ...props }: ListProps): JSX.Element | null =>
  props.total > 0 ? (
    <MoreLines
      {...props}
      title={C.withCount(title, props.total)}
      keyOf={({ line }) => line}
      lineOf={lineOf}
    />
  ) : null;

/** More than this, and what is wrong is hard to see from the lines alone. */
const FEW = 10;

function AboutRefused({ check }: { check: AssignFileCheckResponse }): JSX.Element {
  return (
    <>
      {check.counts.refused > FEW ? <S.Soft>{L.reasonsText(refusedRows(check))}</S.Soft> : null}
      <AboutMarks check={check} />
    </>
  );
}

/** What becomes of each line: first what has to be looked at, last what stays as it is. */
export function Lists({ check }: { check: AssignFileCheckResponse }): JSX.Element {
  const { counts, rows } = check;
  const of = (...outcomes: AssignFileRow['outcome'][]) =>
    rows.filter(({ outcome }) => outcomes.includes(outcome));
  return (
    <A.Lists>
      <List
        title={C.REFUSED_TITLE}
        about={C.refusedAbout(C.toSave(counts) > 0)}
        action={<GetLeftOut check={check} label={C.GET_REFUSED} />}
        note={<AboutRefused check={check} />}
        rows={of('refused')}
        total={counts.refused}
      />
      <List
        title={C.RETURNS_TITLE}
        about={C.RETURNS_ABOUT}
        rows={of('returns')}
        total={counts.returns}
      />
      <List
        title={C.saveTitle(counts.returns)}
        rows={of('new', 'also')}
        total={counts.new + counts.also}
      />
      <List
        title={C.EXISTING_TITLE}
        about={C.EXISTING_ABOUT}
        rows={of('existing')}
        total={counts.existing}
      />
    </A.Lists>
  );
}
