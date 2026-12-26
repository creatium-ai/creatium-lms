'use client';

import {
  spreadsheetFaultMessage,
  type SpreadsheetCheckResponse,
  type SpreadsheetCourse,
  type SpreadsheetFault,
} from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { COUNT_COPY, number } from '../../people/_copy/import';
import { MoreLines } from '../../people/_import/MoreLines';
import * as S from '../../people/_import/styles';
import * as C from '../_copy/spreadsheet';
import { Tiles, Whole } from './styles';

const lessonsOf = ({ courses }: SpreadsheetCheckResponse): number =>
  courses.reduce((sum, { lessons }) => sum + lessons, 0);
const hereOf = ({ courses }: SpreadsheetCheckResponse): number =>
  courses.filter(({ exists }) => exists).length;
const faultsOf = ({ faults, faultsLeftOut }: SpreadsheetCheckResponse): number =>
  faults.length + faultsLeftOut;

/** How many there are of what matters now: faults while there are any, else titles that are here. */
export function countsOf(check: SpreadsheetCheckResponse): [number, string][] {
  const lessons = lessonsOf(check);
  const all: [number, string][] = [
    [check.courses.length, C.COURSES_WORD(check.courses.length)],
    [lessons, C.LESSONS(lessons)],
  ];
  const last: [number, string] = check.checked
    ? [hereOf(check), COUNT_COPY.existing]
    : [faultsOf(check), C.TO_FIX];
  return last[0] > 0 ? [...all, last] : all;
}

/** What the import does with the courses, and with any of the same title. A fault says enough. */
function WhatHappens({ check }: { check: SpreadsheetCheckResponse }): JSX.Element | null {
  const here = hereOf(check);
  if (!check.checked) {
    return null;
  }
  return here > 0 ? (
    <Notice tone="warning">{C.sameTitle(here)}</Notice>
  ) : (
    <Notice tone="info">{C.DRAFTS_ONLY}</Notice>
  );
}

/** What to look at before going on, when there is something. */
function Warnings({ check }: { check: SpreadsheetCheckResponse }): JSX.Element {
  const { encoding, ignoredColumns } = check;
  return (
    <>
      {encoding === 'windows-1252' ? <Notice tone="warning">{C.GUESSED_LETTERS}</Notice> : null}
      {ignoredColumns.length > 0 ? (
        <Notice tone="neutral">{C.ignoredCopy(ignoredColumns)}</Notice>
      ) : null}
    </>
  );
}

const FaultLine = (fault: SpreadsheetFault): JSX.Element => (
  <Whole>
    <b>{C.faultPlace(fault)}</b>
    <span>{spreadsheetFaultMessage(fault)}</span>
  </Whole>
);

const CourseLine = (course: SpreadsheetCourse): JSX.Element => (
  <Whole>
    <b>{course.title}</b>
    <span>{C.insideOf(course)}</span>
    {course.exists ? <span>{C.HERE_ALREADY}</span> : null}
  </Whole>
);

/** What has to be fixed, or the courses when nothing has to be. */
function WhatIsIn({ check }: { check: SpreadsheetCheckResponse }): JSX.Element {
  return check.checked ? (
    <MoreLines
      title={C.COURSES_LABEL}
      rows={check.courses}
      total={check.courses.length}
      keyOf={({ title }) => title}
      lineOf={CourseLine}
    />
  ) : (
    <MoreLines
      title={C.FAULTS_TITLE}
      about={C.FAULTS_ABOUT}
      rows={check.faults}
      total={faultsOf(check)}
      keyOf={({ line, column, reason }) => `${line} ${column} ${reason}`}
      lineOf={FaultLine}
    />
  );
}

export interface CheckedProps {
  file: string;
  check: SpreadsheetCheckResponse;
  onSave: () => void;
  onAnother: () => void;
}

/** What the file will make, before it does. A file with a fault can only be chosen again. */
export function Checked({ file, check, onSave, onAnother }: CheckedProps): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const good = check.checked !== undefined;
  return (
    <>
      <S.Panel>
        <S.Title ref={title} tabIndex={-1}>
          {file}
        </S.Title>
        <Tiles aria-label={C.COUNTS_LABEL}>
          {countsOf(check).map(([count, what]) => (
            <li key={what}>
              <S.Count>{number(count)}</S.Count> <S.Soft as="span">{what}</S.Soft>
            </li>
          ))}
        </Tiles>
        <Warnings check={check} />
        <WhatHappens check={check} />
        <S.Buttons>
          {good ? <Button onClick={onSave}>{C.saveLabel(check.courses.length)}</Button> : null}
          <Button variant={good ? 'tertiary' : 'primary'} onClick={onAnother}>
            {C.CHOOSE_ANOTHER}
          </Button>
        </S.Buttons>
      </S.Panel>
      <WhatIsIn check={check} />
    </>
  );
}
