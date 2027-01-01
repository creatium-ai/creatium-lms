'use client';

import { styled } from '@mui/material/styles';
import { RowList, type TableColumn } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { GRADES_COPY, type LessonLine } from '../../../../_grades/words';
import { CalmTable, NarrowOnly, Opener, WideOnly } from '../../../_ui/calm-list';
import { Muted } from '../../../_list/styles';
import { ScoreText } from '../_scores/ScoreText';
import { GRADEBOOK_COPY as C } from './copy';
import { GradesDialog } from './GradesDialog';
import type { GradebookView, PersonGrades } from './load';

type Book = Extract<GradebookView, { kind: 'book' }>;
/** What there is a column for, besides the person. */
type Shown = Pick<Book, 'lessons' | 'categories' | 'enabled'>;
type Open = (person: PersonGrades) => void;

export interface GradesTableProps extends Shown {
  courseId: string;
  rows: PersonGrades[];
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
const GradeCell = ({ grade }: { grade: string | null }): JSX.Element =>
  grade === null ? <None /> : <Grade>{grade}</Grade>;

/** The name stays in view while the lessons scroll sideways, and the grade ends the row. */
const columnsFor = (
  { lessons, categories, enabled }: Shown,
  onOpen: Open,
): TableColumn<PersonGrades>[] => [
  {
    key: 'name',
    header: C.name,
    width: NAME_WIDTH,
    pinned: true,
    cell: (person) => (
      <Opener type="button" onClick={() => onOpen(person)}>
        {person.name}
      </Opener>
    ),
  },
  ...lessons.map(({ id, title }, index) => ({
    key: id,
    header: <Heading>{title}</Heading>,
    width: LESSON_WIDTH,
    cell: ({ lines }: PersonGrades) => {
      const line = lines[index];
      return line ? <LessonCell {...line} /> : <None />;
    },
  })),
  ...categories.map(({ id, name }, index) => ({
    key: id,
    header: <Heading>{name}</Heading>,
    width: LESSON_WIDTH,
    cell: ({ totals }: PersonGrades) => <GradeCell grade={totals[index] ?? null} />,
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
export function GradesTable({ courseId, rows, busy, ...shown }: GradesTableProps): JSX.Element {
  const { categories, enabled } = shown;
  const [seen, setSeen] = useState<string | null>(null);
  const open = rows.find(({ key }) => key === seen);
  const columns = columnsFor(shown, ({ key }) => setSeen(key));
  return (
    <>
      <WideOnly>
        <CalmTable
          minWidth={NAME_WIDTH + (columns.length - 1) * LESSON_WIDTH}
          caption={C.table}
          columns={columns}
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
      {open ? (
        <GradesDialog
          person={open}
          {...{ courseId, categories, enabled }}
          onClose={() => setSeen(null)}
        />
      ) : null}
    </>
  );
}
