'use client';

import type { CourseSurvey, SurveyQuestion, SurveyResult } from '@open-lms/contracts';
import { Meter, SectionCard } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { answersText, averageText, FEEDBACK_COPY as C } from './copy';
import { RESULTS_ID } from './FeedbackSection';
import type { FirstTexts } from './load';
import * as S from './styles';
import { TextAnswers } from './TextAnswers';

interface AnswerProps {
  courseId: string;
  question: SurveyQuestion;
  result: SurveyResult;
  texts: FirstTexts;
}

const Average = ({ result }: AnswerProps): JSX.Element => (
  <p>
    {result.average === null ? null : (
      <>
        <b>{averageText(result.average)}</b>
        {' · '}
      </>
    )}
    {answersText(result.answered)}
  </p>
);

/** Every option, also one that nobody chose. */
const Chosen = ({ question, result }: AnswerProps): JSX.Element => (
  <S.Counts>
    {question.options.map(({ id, text }) => {
      const count = result.counts.find(({ value }) => value === id)?.count ?? 0;
      return (
        <div key={id}>
          <dt>{text}</dt>
          <Meter value={result.answered === 0 ? 0 : count / result.answered} />
          <dd>{count}</dd>
        </div>
      );
    })}
  </S.Counts>
);

const Written = ({ courseId, question, texts, result }: AnswerProps): JSX.Element =>
  result.answered === 0 ? (
    <p>{C.noTexts}</p>
  ) : (
    <TextAnswers courseId={courseId} questionId={question.id} first={texts[question.id] ?? null} />
  );

const ANSWERS = { stars: Average, choice: Chosen, text: Written } as const;

export interface ResultsCardProps {
  courseId: string;
  survey: CourseSurvey;
  texts: FirstTexts;
}

/** What people answered, question by question. */
export function ResultsCard({ courseId, survey, texts }: ResultsCardProps): JSX.Element {
  return (
    <SectionCard id={RESULTS_ID} title={C.results} description={answersText(survey.answers)}>
      <S.Stack>
        {survey.questions.map((question) => {
          const result = survey.results.find(({ questionId }) => questionId === question.id);
          const Answers = ANSWERS[question.kind];
          return result === undefined ? null : (
            <S.Result key={question.id}>
              <h3>{question.text}</h3>
              <Answers {...{ courseId, question, result, texts }} />
            </S.Result>
          );
        })}
      </S.Stack>
    </SectionCard>
  );
}
