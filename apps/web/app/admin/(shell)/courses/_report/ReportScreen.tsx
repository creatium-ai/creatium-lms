'use client';

import type { LessonReport as Report } from '@open-lms/contracts';
import { Breadcrumbs, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink, Fact, PageStack, ShellLink } from '../../../_ui/parts';
import {
  PROGRESS_INTRO_ONE,
  PROGRESS_INTRO_TEAMS,
  REPORT_TITLE,
  THIS_COURSE,
} from '../_copy/courses';
import type { Abilities } from '../_course/abilities';
import { MissingCourse } from '../_course/CourseScreen';
import { Wrap } from '../_course/styles';
import { gradebookPath } from '../_gradebook/address';
import { GRADEBOOK_COPY } from '../_gradebook/copy';
import { HandInsSection } from '../_hand-ins/HandInsSection';
import type { HandInsView } from '../_hand-ins/load';
import { LearnersSection } from '../_learners/LearnersSection';
import type { LearnersView } from '../_learners/load';
import { SessionsSection } from '../_sessions/SessionsSection';
import type { SessionsView } from '../_sessions/load';
import { reportPath } from '../_list/areas';
import { PROGRESS_PATH } from '../_list/list-state';
import { LessonReport } from './LessonReport';

export interface ReportScreenProps {
  /** Null for an address that is not a course's. */
  report: {
    id: string;
    title: string | null;
    view: LearnersView;
    lessons: Promise<Report | null> | null;
    sessions?: SessionsView;
    handIns?: HandInsView;
  } | null;
  abilities: Abilities;
  /** False for a manager of some teams, whom the API gives only their own people. */
  everyone: boolean;
}

/** One course's progress report: everyone the viewer may see in it, removed people included. */
export function ReportScreen({ report, abilities, everyone }: ReportScreenProps): JSX.Element {
  if (report === null || report.view.kind === 'missing') {
    return <MissingCourse back={PROGRESS_PATH} />;
  }
  const { id, view, sessions, handIns } = report;
  const title = report.title ?? REPORT_TITLE;
  const trail = [{ label: 'Analytics', href: PROGRESS_PATH }, { label: title }];
  const base =
    report.title === null ? `${PROGRESS_PATH}/${id}` : reportPath({ id, title: report.title });
  return (
    <PageStack>
      <PageHeader
        title={<Wrap>{title}</Wrap>}
        description={everyone ? PROGRESS_INTRO_ONE : <Fact>{PROGRESS_INTRO_TEAMS}</Fact>}
        breadcrumbs={<Breadcrumbs items={trail} linkComponent={ShellLink} />}
        actions={<ActionLink href={gradebookPath(id)}>{GRADEBOOK_COPY.title}</ActionLink>}
      />
      <LearnersSection
        course={{ id, title: report.title ?? THIS_COURSE }}
        view={view}
        base={base}
        abilities={abilities}
        everyone={everyone}
      >
        {sessions === undefined ? null : <SessionsSection courseId={id} view={sessions} />}
        {handIns === undefined ? null : <HandInsSection courseId={id} view={handIns} />}
        {report.lessons && (
          <LessonReport lessons={report.lessons} course={{ id, title: report.title }} />
        )}
      </LearnersSection>
    </PageStack>
  );
}
