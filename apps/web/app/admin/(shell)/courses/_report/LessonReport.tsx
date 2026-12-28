'use client';

import { styled } from '@mui/material/styles';
import type { LessonReport as Report } from '@open-lms/contracts';
import type { TableColumn } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { Suspense, use, type JSX } from 'react';
import { ownName } from '../../../../_api/module-name';
import { CalmTable } from '../../../_ui/calm-list';
import { Fold, Folds, Lead } from '../../../_ui/Fold';
import { Wrap } from '../_course/styles';

type Lesson = Report['items'][number];
type Props = { lessons: Promise<Report | null> };

const TITLE = 'Completion by lesson';
const columns: TableColumn<Lesson>[] = [
  {
    key: 'lesson',
    header: 'Lesson',
    cell: ({ title, moduleTitle }) => (
      <Wrap>
        {/* The report does not say at which place a module without a name is. */}
        {ownName(moduleTitle) && (
          <Lead as="span">
            {moduleTitle}
            <br />
          </Lead>
        )}
        {title}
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

function LessonTable({ report }: { report?: Report | null }): JSX.Element {
  const router = useRouter();
  return (
    <Counts
      caption={TITLE}
      columns={columns}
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

function Loaded({ lessons }: Props): JSX.Element {
  return <LessonTable report={use(lessons)} />;
}

export function LessonReport({ lessons }: Props): JSX.Element {
  return (
    <Folds>
      <Fold title={TITLE}>
        <Lead>Counts include only current enrollments.</Lead>
        <Suspense fallback={<LessonTable />}>
          <Loaded lessons={lessons} />
        </Suspense>
      </Fold>
    </Folds>
  );
}
