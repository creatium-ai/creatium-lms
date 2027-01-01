'use client';

import {
  MAX_POLL_PEOPLE_SHOWN,
  type PollContent,
  type PollPerson,
  type PollReport,
} from '@open-lms/contracts';
import {
  Breadcrumbs,
  Button,
  Meter,
  Notice,
  PageHeader,
  type TableColumn,
} from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { countOf, percentOf, shareOf } from '../../../../_poll/share';
import type { ListProblem } from '../../../_list/problem';
import { CalmTable } from '../../../_ui/calm-list';
import { PageStack, ShellLink } from '../../../_ui/parts';
import { useFileExport } from '../../../_ui/useFileExport';
import { MissingCourse } from '../_course/CourseScreen';
import { Wrap } from '../_course/styles';
import { Card, Stack } from '../_feedback/styles';
import { EXPORT_COPY } from '../_learners/learners-copy';
import { reportPath } from '../_list/areas';
import { CoursesProblem } from '../_list/CoursesProblem';
import { PROGRESS_PATH } from '../_list/list-state';
import { answeredBy, firstOnly, POLL_EXPORT, POLL_REPORT as C } from './copy';
import * as S from './styles';

interface PollFound {
  kind: 'poll';
  courseId: string;
  itemId: string;
  /** What the course is called, or null when the address did not help to find that. */
  course: string | null;
  report: PollReport;
}

export type PollView = PollFound | { kind: 'missing' } | { kind: 'problem'; problem: ListProblem };

const Bars = ({ content, results }: PollReport): JSX.Element => (
  <S.Bars>
    {content.options.map(({ id, text }) => (
      <div key={id}>
        <dt>{text}</dt>
        <Meter value={shareOf(results, id)} />
        <dd>{countOf(results, id)}</dd>
        <dd>{percentOf(results, id)}</dd>
      </div>
    ))}
  </S.Bars>
);

/** Without names, no number is there before enough people answered. */
function Results(report: PollReport): JSX.Element {
  const { content, results } = report;
  const isWaiting = !content.withNames && results.answered === 0;
  return (
    <Card title={C.results} description={isWaiting ? C.tooFew : answeredBy(results.answered)}>
      <Stack>
        <S.Lead>{content.question}</S.Lead>
        {isWaiting ? null : <Bars {...report} />}
        {content.withNames ? null : <S.Lead>{C.anonymous}</S.Lead>}
      </Stack>
    </Card>
  );
}

const pickedBy = ({ options }: PollContent, { optionIds }: PollPerson): string =>
  options
    .filter(({ id }) => optionIds.includes(id))
    .map(({ text }) => text)
    .join(', ');

const columnsOf = (content: PollContent): TableColumn<PollPerson>[] => [
  {
    key: 'name',
    header: C.name,
    cell: ({ displayName, email }) => <Wrap>{displayName ?? email}</Wrap>,
  },
  { key: 'answer', header: C.answer, cell: (person) => <Wrap>{pickedBy(content, person)}</Wrap> },
];

/** Only for a poll that shows names. */
function People({ content, people }: { content: PollContent; people: PollPerson[] }): JSX.Element {
  const isCut = people.length === MAX_POLL_PEOPLE_SHOWN;
  return (
    <Card title={C.answers} description={isCut ? firstOnly(people.length) : undefined}>
      <CalmTable
        caption={C.answers}
        columns={columnsOf(content)}
        minWidth={0}
        rows={people}
        getRowId={({ userId }) => userId}
        empty={C.noPeople}
      />
    </Card>
  );
}

function Found({ courseId, itemId, course, report }: PollFound): JSX.Element {
  const file = useFileExport(`${PROGRESS_PATH}/${courseId}/polls/${itemId}/export`, 'poll');
  const { title, content, people } = report;
  const back = course
    ? reportPath({ id: courseId, title: course })
    : `${PROGRESS_PATH}/${courseId}`;
  const trail = [
    { label: 'Analytics', href: PROGRESS_PATH },
    { label: course ?? C.course, href: back },
    { label: title },
  ];
  return (
    <PageStack>
      <PageHeader
        title={<Wrap>{title}</Wrap>}
        description={C.everyone}
        breadcrumbs={<Breadcrumbs items={trail} linkComponent={ShellLink} />}
        actions={
          <Button
            variant="secondary"
            onClick={file.run}
            loading={file.busy}
            busyLabel={EXPORT_COPY.busy}
            disabled={report.results.answered === 0}
          >
            {EXPORT_COPY.label}
          </Button>
        }
      />
      {file.problem ? (
        <Notice tone="warning" role="alert">
          {POLL_EXPORT[file.problem]}
        </Notice>
      ) : null}
      <Results {...report} />
      {people && report.results.answered > 0 ? <People content={content} people={people} /> : null}
    </PageStack>
  );
}

/** What came of a poll, and who picked what only where learners were told so. */
export function PollScreen({ view }: { view: PollView }): JSX.Element {
  if (view.kind === 'missing') {
    return <MissingCourse back={PROGRESS_PATH} />;
  }
  return view.kind === 'problem' ? (
    <PageStack>
      <CoursesProblem problem={view.problem} base={PROGRESS_PATH} />
    </PageStack>
  ) : (
    <Found {...view} />
  );
}
