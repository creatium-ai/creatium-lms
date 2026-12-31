'use client';

import type { CourseSurvey } from '@open-lms/contracts';
import { SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { feedbackPath } from '../_course/model';
import { EditLink } from '../_outline/details-styles';
import { answersText, askedText, averageText, FEEDBACK_COPY as C } from './copy';
import type { FeedbackView } from './load';
import * as S from './styles';

export const RESULTS_ID = 'answers';

export interface FeedbackSectionProps {
  courseId: string;
  view: FeedbackView | undefined;
}

/** The average of the first question with stars, and the way to all the answers. */
function SoFar({ courseId, survey }: { courseId: string; survey: CourseSurvey }): JSX.Element {
  const average = survey.results.find((result) => result.average !== null)?.average ?? null;
  return (
    <S.SoFar>
      {average === null ? null : <b>{averageText(average)}</b>}
      <EditLink href={`${feedbackPath(courseId)}#${RESULTS_ID}`}>
        {answersText(survey.answers)}
      </EditLink>
    </S.SoFar>
  );
}

/** One line on a course's own page: what it asks once it is finished. */
export function FeedbackSection({ courseId, view }: FeedbackSectionProps): JSX.Element | null {
  if (!view || view.kind === 'missing') {
    return null;
  }
  const survey = view.kind === 'survey' ? view.survey : null;
  return (
    <SectionCard
      title={C.title}
      description={survey === null ? C.unread : askedText(survey)}
      actions={
        <EditLink href={feedbackPath(courseId)} aria-label={`${C.change} feedback`}>
          {C.change}
        </EditLink>
      }
    >
      {survey !== null && survey.answers > 0 ? <SoFar courseId={courseId} survey={survey} /> : null}
    </SectionCard>
  );
}
