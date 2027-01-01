'use client';

import { Button } from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { placeText, QUESTIONS_COPY as C } from './copy';
import { Heading } from './Heading';
import * as S from './styles';
import type { Answered, Questions } from './use-questions';

const noteOf = (isRight: boolean, isGiven: boolean): string | null => {
  if (isRight) {
    return C.rightAnswer;
  }
  return isGiven ? C.yourAnswer : null;
};

function Options({ asked, given, shown }: Answered): JSX.Element {
  const chosen = 'optionIds' in given ? given.optionIds : [];
  return (
    <S.Options>
      {asked.question.options.map(({ id, text }) => {
        const isRight = shown.rightOptionIds.includes(id);
        const note = noteOf(isRight, chosen.includes(id));
        return (
          <li key={id} data-right={isRight || undefined}>
            {text}
            {note ? <small>{note}</small> : null}
          </li>
        );
      })}
    </S.Options>
  );
}

/** What was typed, and what counts as right where it was not. */
function Typed({ given, shown }: Answered): JSX.Element {
  return (
    <S.Options>
      <li data-right={shown.right || undefined}>
        {'text' in given ? given.text : ''}
        <small>{C.yourAnswer}</small>
      </li>
      {shown.right ? null : (
        <li data-right>
          {shown.accepted.join(', ')}
          <small>{C.rightAnswer}</small>
        </li>
      )}
    </S.Options>
  );
}

interface AnswerSaidProps {
  answered: Answered;
  work: Questions;
}

/** A question that was just answered: what was right, and why. */
export function AnswerSaid({ answered, work }: AnswerSaidProps): JSX.Element {
  const { asked, shown } = answered;
  const { question, place, total } = asked;
  const goOn = (event: FormEvent) => {
    event.preventDefault();
    work.goOn();
  };
  return (
    <S.Part noValidate onSubmit={goOn}>
      <S.Quiet>{placeText(place, total)}</S.Quiet>
      <Heading>{question.text}</Heading>
      {question.kind === 'text' ? <Typed {...answered} /> : <Options {...answered} />}
      <S.Said role="status">
        <strong>{shown.right ? C.right : C.wrong}</strong>
        {shown.explanation ? <p>{shown.explanation}</p> : null}
      </S.Said>
      <Button type="submit" size="lg">
        {place < total ? C.next : C.result}
      </Button>
    </S.Part>
  );
}
