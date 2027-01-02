'use client';

import {
  MAX_QUESTION_OPTION_LENGTH,
  type AskedQuestion,
  type GivenAnswer,
  type RunningTry,
} from '@open-lms/contracts';
import { Button, Checkbox, RadioGroup, TextField } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import { placeText, QUESTIONS_COPY as C, TROUBLE } from './copy';
import { Heading } from './Heading';
import * as S from './styles';
import type { Questions } from './use-questions';

interface Typed {
  ids: readonly string[];
  text: string;
}

interface FieldProps {
  question: AskedQuestion;
  typed: Typed;
  change: (typed: Partial<Typed>) => void;
  disabled: boolean;
}

function Several({ question, typed, change, disabled }: FieldProps): JSX.Element {
  const { ids } = typed;
  return (
    <S.Several aria-label={question.text} disabled={disabled}>
      <S.Quiet>{C.severalHint}</S.Quiet>
      {question.options.map(({ id, text }) => (
        <Checkbox
          key={id}
          label={text}
          checked={ids.includes(id)}
          onChange={(isOn) =>
            change({ ids: isOn ? [...ids, id] : ids.filter((one) => one !== id) })
          }
        />
      ))}
    </S.Several>
  );
}

/** The way this kind of question is answered. */
function AnswerField(props: FieldProps): JSX.Element {
  const { question, typed, change, disabled } = props;
  if (question.kind === 'multiple') {
    return <Several {...props} />;
  }
  return question.kind === 'text' ? (
    <TextField
      label={<S.Prompt>{C.typed}</S.Prompt>}
      placeholder={C.typedExample}
      maxLength={MAX_QUESTION_OPTION_LENGTH}
      autoComplete="off"
      value={typed.text}
      disabled={disabled}
      onChange={(event) => change({ text: event.target.value })}
    />
  ) : (
    <RadioGroup
      aria-label={question.text}
      options={question.options.map(({ id, text }) => ({ value: id, label: text }))}
      value={typed.ids[0] ?? ''}
      disabled={disabled}
      onChange={(id) => change({ ids: [id] })}
    />
  );
}

function givenOf({ kind }: AskedQuestion, { ids, text }: Typed): GivenAnswer | null {
  if (kind === 'text') {
    return text.trim() === '' ? null : { text: text.trim() };
  }
  return ids.length === 0 ? null : { optionIds: [...ids] };
}

interface QuestionProps {
  work: Questions;
  running: RunningTry;
}

/** The question that is next, and one button. It is there for as long as this question is. */
export function Question({ work, running }: QuestionProps): JSX.Element {
  const { question, place, total } = running;
  const { trouble, isBusy } = work;
  const [typed, setTyped] = useState<Typed>({ ids: [], text: '' });
  const change = (next: Partial<Typed>) => {
    work.typing();
    setTyped((now) => ({ ...now, ...next }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    work.answer(running, givenOf(question, typed));
  };
  return (
    <S.Part noValidate onSubmit={submit}>
      <S.Quiet>{placeText(place, total)}</S.Quiet>
      <Heading>{question.text}</Heading>
      <AnswerField {...{ question, typed, change }} disabled={isBusy} />
      <div role="alert">{trouble ? <S.Problem>{TROUBLE[trouble]}</S.Problem> : null}</div>
      <Button type="submit" size="lg" loading={isBusy} busyLabel={C.sending}>
        {C.answer}
      </Button>
    </S.Part>
  );
}
