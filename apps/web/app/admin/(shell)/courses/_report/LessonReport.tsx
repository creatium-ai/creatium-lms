'use client';

import { styled } from '@mui/material/styles';
import { cutText, type LessonReport as Report } from '@open-lms/contracts';
import type { TableColumn } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { Suspense, use, type JSX } from 'react';
import { ownName } from '../../../../_api/module-name';
import { CalmTable } from '../../../_ui/calm-list';
import { Fold, Folds, Lead } from '../../../_ui/Fold';
import { ShellLink } from '../../../_ui/parts';
import { Wrap } from '../_course/styles';
import { PROGRESS_PATH } from '../_list/list-state';

type Lesson = Report['items'][number];
/** `title`: null when the address did not help to find it. */
type ReportedCourse = { id: string; title: string | null };
type Props = { lessons: Promise<Report | null>; course: ReportedCourse };

const TITLE = 'Completion by lesson';
const PollLink = styled(ShellLink)(({ theme }) => ({
  color: theme.maker.border.focused,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
}));

/** The results of a poll, with the course's title for the way back. */
function pollPath({ id, title }: ReportedCourse, itemId: string): string {
  const query = title === null ? '' : `?${new URLSearchParams({ course: cutText(title, 100) })}`;
  return `${PROGRESS_PATH}/${encodeURIComponent(id)}/polls/${encodeURIComponent(itemId)}${query}`;
}

const columnsOf = (course: ReportedCourse): TableColumn<Lesson>[] => [
  {
    key: 'lesson',
    header: 'Lesson',
    cell: ({ id, title, moduleTitle, poll }) => (
      <Wrap>
        {/* The report does not say at which place a module without a name is. */}
        {ownName(moduleTitle) && (
          <Lead as="span">
            {moduleTitle}
            <br />
          </Lead>
        )}
        {poll ? <PollLink href={pollPath(course, id)}>{title}</PollLink> : title}
      </Wrap>
    ),
  },
  { key: 'started', header: 'Started', align: 'end', cell: (row) => row.started },
  { key: 'finished', header: 'Finished', align: 'end', cell: (row) => row.finished },
];

const Counts = styled(CalmTable)(({ theme }) => ({
  [theme.breakpoints.down('sm')]: {
    '& th, & td': { paddingInline: theme.maker.space.xxs },
  },
})) as typeof CalmTable;

interface TableProps {
  course: ReportedCourse;
  report?: Report | null;
}

function LessonTable({ course, report }: TableProps): JSX.Element {
  const router = useRouter();
  return (
    <Counts
      caption={TITLE}
      columns={columnsOf(course)}
      minWidth={0}
      rows={report?.items ?? []}
      getRowId={(row) => row.id}
      loading={report === undefined}
      error={
        report === null
          ? { message: 'Could not load lesson counts.', onRetry: () => router.refresh() }
          : null
      }
      empty="This course has no lessons."
    />
  );
}

function Loaded({ lessons, course }: Props): JSX.Element {
  return <LessonTable course={course} report={use(lessons)} />;
}

export function LessonReport(props: Props): JSX.Element {
  return (
    <Folds>
      <Fold title={TITLE}>
        <Lead>Counts include only current enrollments.</Lead>
        <Suspense fallback={<LessonTable course={props.course} />}>
          <Loaded {...props} />
        </Suspense>
      </Fold>
    </Folds>
  );
}
