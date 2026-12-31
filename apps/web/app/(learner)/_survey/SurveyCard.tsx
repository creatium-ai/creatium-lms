'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { LEARNER_CALLS, useCalls } from '../_course/calls';
import { Focused } from '../_course/Focused';
import { SURVEY_COPY as C, TROUBLE, whoSees } from './copy';
import { QuestionField } from './QuestionField';
import * as S from './styles';
import { useSurvey, type Survey } from './use-survey';

export interface SurveyCardProps {
  courseId: string;
  /** The course is completed. Until then nothing is asked. */
  isDone: boolean;
}

function Questions({ survey }: { survey: Survey }): JSX.Element | null {
  const titleId = useId();
  const { asked, given, trouble, sending } = survey;
  if (asked === null) {
    return null;
  }
  return (
    <S.Root aria-labelledby={titleId} data-survey>
      <S.Title id={titleId}>{C.title}</S.Title>
      {asked.questions.map((question) => (
        <QuestionField
          key={question.id}
          question={question}
          value={given[question.id] ?? ''}
          onAnswer={(value) => survey.answer(question.id, value)}
        />
      ))}
      {trouble === null ? null : (
        <Notice tone="warning" role="alert">
          {TROUBLE[trouble]}
        </Notice>
      )}
      <S.Foot>
        <p>{whoSees(asked.withNames)}</p>
        <div>
          <Button variant="secondary" disabled={sending} onClick={survey.skip}>
            {C.skip}
          </Button>
          <Button loading={sending} onClick={() => void survey.send()}>
            {C.send}
          </Button>
        </div>
      </S.Foot>
    </S.Root>
  );
}

/** What the course asks once it is completed. It never stands in the way of anything. */
export function SurveyCard(props: SurveyCardProps): JSX.Element | null {
  // A preview must never read or submit the signed-in person's answers.
  return useCalls() === LEARNER_CALLS ? <LearnerSurvey {...props} /> : null;
}

function LearnerSurvey({ courseId, isDone }: SurveyCardProps): JSX.Element | null {
  const survey = useSurvey(courseId, isDone);
  return survey.end === null ? (
    <Questions survey={survey} />
  ) : (
    <Focused>
      <S.Closed>{C[survey.end]}</S.Closed>
    </Focused>
  );
}
