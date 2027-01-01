'use client';

import type { GradeFileCheckResponse, GradeFileRow } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { saveCsv } from '../../people/_import/csv-file';
import { MoreLines, type MoreLinesProps } from '../../people/_import/MoreLines';
import * as S from '../../people/_import/styles';
import * as A from '../_assign-file/styles';
import * as C from './copy';
import { leftOutRows, rowsOf } from './left-out';

export interface GetLeftOutProps {
  check: GradeFileCheckResponse;
  label: string;
  /** What there is still to do, so it stands out. */
  main?: boolean;
}

export const GetLeftOut = ({ check, label, main }: GetLeftOutProps): JSX.Element => (
  <Button
    variant={main ? 'primary' : 'secondary'}
    onClick={() => saveCsv(C.LEFT_OUT_FILE, leftOutRows(check))}
  >
    {label}
  </Button>
);

/** Whom a line is about: as the LMS knows them, or what was typed when it knows nobody. */
function Who({ person, typed }: GradeFileRow): JSX.Element {
  const email = person?.email ?? typed.email;
  return (
    <S.Who>
      <b>{person?.displayName ?? (email || C.EMPTY_LINE)}</b>
      {person?.displayName ? <span>{email}</span> : null}
    </S.Who>
  );
}

/** The score as it becomes and why, or what is wrong with the line. */
function What({ row }: { row: GradeFileRow }): JSX.Element {
  const isRefused = row.outcome === 'refused';
  const lesson = row.lessonTitle ?? row.typed.lesson;
  return (
    <S.Who>
      <b>{isRefused ? C.reasonText(row) : C.changeText(row)}</b>
      {lesson ? <span>{lesson}</span> : null}
      {isRefused ? null : <span>{row.typed.reason}</span>}
    </S.Who>
  );
}

const lineOf = (row: GradeFileRow): JSX.Element => (
  <>
    <S.LineNumber>{C.lineLabel(row.line)}</S.LineNumber>
    <Who {...row} />
    <What row={row} />
  </>
);

type ListProps = Pick<MoreLinesProps<GradeFileRow>, 'title' | 'about' | 'action' | 'rows'>;
const List = ({ title, rows, ...props }: ListProps): JSX.Element | null =>
  rows.length > 0 ? (
    <MoreLines
      {...props}
      title={C.withCount(title, rows.length)}
      rows={rows}
      total={rows.length}
      keyOf={({ line }) => line}
      lineOf={lineOf}
    />
  ) : null;

/** What becomes of each line: first what has to be looked at, last what stays as it is. */
export const Lists = ({ check }: { check: GradeFileCheckResponse }): JSX.Element => (
  <A.Lists>
    <List
      title={C.REFUSED_TITLE}
      about={C.REFUSED_ABOUT}
      action={<GetLeftOut check={check} label={C.GET_REFUSED} />}
      rows={rowsOf(check, 'refused')}
    />
    <List title={C.NEW_TITLE} rows={rowsOf(check, 'new')} />
    <List title={C.EXISTING_TITLE} about={C.EXISTING_ABOUT} rows={rowsOf(check, 'existing')} />
  </A.Lists>
);
