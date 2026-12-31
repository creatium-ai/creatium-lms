'use client';

import { MAX_STARS, MAX_SURVEY_TEXT_LENGTH, type SurveyQuestion } from '@open-lms/contracts';
import { RadioGroup, TextArea } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { starsText, SURVEY_COPY as C } from './copy';
import * as S from './styles';

export interface QuestionFieldProps {
  question: SurveyQuestion;
  value: string;
  /** The answers are on their way: they stay as they were sent. */
  disabled: boolean;
  onAnswer: (value: string) => void;
}

const STARS = Array.from({ length: MAX_STARS }, (_, index) => index + 1);

const StarShape = (): JSX.Element => (
  <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z" />
  </svg>
);

/** Five radio buttons that look like stars, so the arrow keys work as people expect. */
function Stars({ question, value, disabled, onAnswer }: QuestionFieldProps): JSX.Element {
  const name = useId();
  return (
    <S.Question>
      <legend>{question.text}</legend>
      <S.StarRow>
        {STARS.map((stars) => (
          <S.Star key={stars} data-on={Number(value) >= stars || undefined}>
            <input
              type="radio"
              name={name}
              value={stars}
              disabled={disabled}
              checked={Number(value) === stars}
              aria-label={starsText(stars)}
              onChange={() => onAnswer(String(stars))}
            />
            <StarShape />
          </S.Star>
        ))}
      </S.StarRow>
    </S.Question>
  );
}

const Choice = ({ question, value, disabled, onAnswer }: QuestionFieldProps): JSX.Element => (
  <RadioGroup
    label={<S.Prompt>{question.text}</S.Prompt>}
    options={question.options.map(({ id, text }) => ({ value: id, label: text }))}
    value={value}
    disabled={disabled}
    onChange={onAnswer}
  />
);

const Words = ({ question, value, disabled, onAnswer }: QuestionFieldProps): JSX.Element => (
  <TextArea
    label={<S.Prompt>{question.text}</S.Prompt>}
    placeholder={C.answer}
    rows={3}
    maxLength={MAX_SURVEY_TEXT_LENGTH}
    value={value}
    disabled={disabled}
    onChange={(event) => onAnswer(event.target.value)}
  />
);

const FIELDS = { stars: Stars, choice: Choice, text: Words } as const;

/** One question, answered in the way of its kind. */
export function QuestionField(props: QuestionFieldProps): JSX.Element {
  const Field = FIELDS[props.question.kind];
  return <Field {...props} />;
}
