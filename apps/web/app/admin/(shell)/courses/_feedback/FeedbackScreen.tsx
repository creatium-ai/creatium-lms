'use client';

import { Breadcrumbs, EmptyState, PageHeader } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { ActionLink, Card, ShellLink } from '../../../_ui/parts';
import { coursePath } from '../_course/model';
import { Page } from '../_form/styles';
import { CoursesProblem } from '../_list/CoursesProblem';
import { COURSES_PATH } from '../_list/list-state';
import { AskCard } from './AskCard';
import { FEEDBACK_COPY as C, MISSING } from './copy';
import type { FeedbackPage, FeedbackPageView } from './load';
import { ResultsCard } from './ResultsCard';
import { useFeedback } from './useFeedback';

interface FrameProps {
  course?: FeedbackPage['course'];
  children: ReactNode;
}

function Frame({ course, children }: FrameProps): JSX.Element {
  const trail = course ? [{ label: course.title, href: coursePath(course.id) }] : [];
  return (
    <Page>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs
            linkComponent={ShellLink}
            items={[{ label: 'Courses', href: COURSES_PATH }, ...trail, { label: C.title }]}
          />
        }
        title={C.title}
      />
      {children}
    </Page>
  );
}

function OneCourse({ course, survey: source, texts }: FeedbackPage): JSX.Element {
  const feedback = useFeedback(course.id, source);
  const { survey } = feedback;
  return (
    <Frame course={course}>
      <AskCard feedback={feedback} />
      {survey.answers > 0 ? (
        <ResultsCard courseId={course.id} survey={survey} texts={texts} />
      ) : null}
    </Frame>
  );
}

/** What a course asks once it is finished and what people said, or why it cannot be shown. */
export function FeedbackScreen({ view }: { view: FeedbackPageView }): JSX.Element {
  if (view.kind === 'page') {
    return <OneCourse key={view.course.id} {...view} />;
  }
  if (view.kind === 'problem') {
    return (
      <Frame>
        <CoursesProblem problem={view.problem} />
      </Frame>
    );
  }
  return (
    <Frame>
      <Card>
        <EmptyState
          title={MISSING.title}
          body={MISSING.body}
          action={<ActionLink href={COURSES_PATH}>{MISSING.back}</ActionLink>}
        />
      </Card>
    </Frame>
  );
}
