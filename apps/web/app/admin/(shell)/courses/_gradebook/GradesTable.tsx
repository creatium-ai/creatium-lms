'use client';

import { styled } from '@mui/material/styles';
import { RowList, type TableColumn } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { GRADES_COPY, type LessonLine } from '../../../../_grades/words';
import { CalmTable, NarrowOnly, WideOnly } from '../../../_ui/calm-list';
import { Muted } from '../../../_list/styles';
import { ScoreText } from '../_scores/ScoreText';
import { GRADEBOOK_COPY as C } from './copy';
import { GradesDialog } from './GradesDialog';
import type { GradebookView, PersonGrades } from './load';

type Lessons = Extract<GradebookView, { kind: 'book' }>['lessons'];

export interface GradesTableProps {
  rows: PersonGrades[];
  lessons: Lessons;
  /** Whether the course gives a grade. */
  enabled: boolean;
  busy: boolean;
}

const NAME_WIDTH = 200;
const LESSON_WIDTH = 150;

/** A long lesson name goes on in more lines, so it makes its column no wider. */
const Heading = styled('span')({
  display: 'block',
  minWidth: LESSON_WIDTH - 32,
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
});
const Grade = styled('span')({ fontWeight: 600, fontVariantNumeric: 'tabular-nums' });

const None = (): JSX.Element => <Muted>{GRADES_COPY.none}</Muted>;
/** A score that is not final stays in view beside the mark. */
const LessonCell = ({ score, isMarked }: LessonLine): JSX.Element => (
  <>
    {score ? <ScoreText score={score} /> : null}
    {isMarked ? <Muted>{GRADES_COPY.marked}</Muted> : null}
    {score || isMarked ? null : <None />}
  </>
);
const GradeCell = ({ grade }: PersonGrades): JSX.Element =>
  grade === null ? <None /> : <Grade>{grade}</Grade>;

/** The name stays in view while the lessons scroll sideways, and the grade ends the row. */
const columnsFor = (lessons: Lessons, enabled: boolean): TableColumn<PersonGrades>[] => [
  { key: 'name', header: C.name, width: NAME_WIDTH, pinned: true, cell: ({ name }) => name },
  ...lessons.map(({ id, title }, index) => ({
    key: id,
    header: <Heading>{title}</Heading>,
    width: LESSON_WIDTH,
    cell: ({ lines }: PersonGrades) => {
      const line = lines[index];
      return line ? <LessonCell {...line} /> : <None />;
    },
  })),
  ...(enabled
    ? [{ key: 'grade', header: GRADES_COPY.grade, width: LESSON_WIDTH, cell: GradeCell }]
    : []),
];

/** What a phone says of a person in one line. A press has the rest. */
function captionOf({ lines, grade }: PersonGrades, enabled: boolean): string {
  if (enabled) {
    const isFigure = grade !== null && grade !== GRADES_COPY.onlyMarked;
    return isFigure ? `${GRADES_COPY.grade} ${grade}` : (grade ?? GRADES_COPY.none);
  }
  return `${lines.filter(({ score }) => score !== null).length} of ${lines.length} scores`;
}

/** The gradebook: a table where there is room, and on a phone a list that opens each person. */
export function GradesTable({ rows, lessons, enabled, busy }: GradesTableProps): JSX.Element {
  const [seen, setSeen] = useState<string | null>(null);
  const open = rows.find(({ key }) => key === seen);
  return (
    <>
      <WideOnly>
        <CalmTable
          minWidth={NAME_WIDTH + (lessons.length + (enabled ? 1 : 0)) * LESSON_WIDTH}
          caption={C.table}
          columns={columnsFor(lessons, enabled)}
          rows={rows}
          getRowId={({ key }) => key}
          getRowLabel={({ name }) => name}
          busy={busy}
        />
      </WideOnly>
      <NarrowOnly aria-busy={busy || undefined}>
        <RowList
          aria-label={C.table}
          items={rows.map((row) => ({
            key: row.key,
            title: row.name,
            caption: captionOf(row, enabled),
            onClick: () => setSeen(row.key),
          }))}
        />
      </NarrowOnly>
      {open ? <GradesDialog person={open} enabled={enabled} onClose={() => setSeen(null)} /> : null}
    </>
  );
}
