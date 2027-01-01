'use client';

import {
  MAX_POLL_OPTION_LENGTH,
  MAX_POLL_OPTIONS,
  MAX_POLL_QUESTION_LENGTH,
  MAX_TITLE_LENGTH,
  PollShown,
} from '@open-lms/contracts';
import { Button, IconButton, Select, Switch, TextField, TrashIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { fieldId } from '../_form/useCourseForm';
import { ADD_COPY } from './_add/add-copy';
import * as S from './_add/add-styles';
import { OpeningField } from './OpeningField';
import { POLL_COPY as C, SHOWN_COPY } from './poll-copy';
import { canTakeOut, withAnswer } from './poll-lesson';
import { AnswerRow, Answers } from './poll-styles';
import { answerId, QUESTION_ID, type PollLesson } from './usePollLesson';

const SHOWN = PollShown.options.map((value) => ({ value, label: SHOWN_COPY[value] }));

export interface PollFieldsProps {
  lesson: PollLesson;
  /** The answers that people could pick already, by their ids. Null while nobody answered. */
  fixed?: ReadonlySet<string> | null;
  /** Which module it goes to, where that can be chosen. */
  into?: ReactNode;
}

interface AnswerProps extends PollFieldsProps {
  id: string;
  text: string;
  place: number;
}

/** One answer. One that people could pick stays what it is. */
function Answer({ lesson, fixed, id, text, place }: AnswerProps): JSX.Element {
  const { values, errors, set } = lesson;
  const isFixed = fixed?.has(id) === true;
  const others = values.answers.filter((one) => one.id !== id);
  const say = (typed: string) =>
    set({ answers: values.answers.map((one) => (one.id === id ? { id, text: typed } : one)) });
  return (
    <AnswerRow>
      <TextField
        id={answerId(id)}
        aria-label={C.answer(place)}
        placeholder={C.answerExample}
        maxLength={MAX_POLL_OPTION_LENGTH}
        value={text}
        disabled={isFixed}
        error={errors.answers?.[id]}
        onChange={(event) => say(event.target.value)}
      />
      {!isFixed && canTakeOut(values.answers) ? (
        <IconButton size="md" aria-label={C.remove(place)} onClick={() => set({ answers: others })}>
          <TrashIcon />
        </IconButton>
      ) : null}
    </AnswerRow>
  );
}

function AnswerList(props: PollFieldsProps): JSX.Element {
  const { values, set } = props.lesson;
  return (
    <Answers>
      <legend>{C.answers}</legend>
      {props.fixed ? <S.Note>{C.fixed}</S.Note> : null}
      {values.answers.map(({ id, text }, index) => (
        <Answer key={id} {...props} id={id} text={text} place={index + 1} />
      ))}
      {values.answers.length < MAX_POLL_OPTIONS ? (
        <div>
          <Button variant="tertiary" onClick={() => set({ answers: withAnswer(values.answers) })}>
            {C.addAnswer}
          </Button>
        </div>
      ) : null}
    </Answers>
  );
}

/** How it is answered, and who sees what. */
function Settings({ lesson, fixed }: PollFieldsProps): JSX.Element {
  const { values, errors, set } = lesson;
  return (
    <>
      <Select
        label={C.results}
        options={SHOWN}
        value={values.showResults}
        onChange={(value) => set({ showResults: PollShown.parse(value) })}
      />
      <Switch label={C.many} checked={values.many} onChange={(many) => set({ many })} />
      <Switch
        label={C.withNames}
        description={values.withNames ? C.named : C.anonymous}
        disabled={Boolean(fixed)}
        checked={values.withNames}
        onChange={(withNames) => set({ withNames })}
      />
      <Switch
        label={C.optional}
        checked={values.optional}
        onChange={(optional) => set({ optional })}
      />
      <OpeningField
        values={values.opens}
        error={errors.opens}
        onChange={(opens) => set({ opens })}
      />
    </>
  );
}

/** A poll: what it asks, what there is to pick, and who sees the answers. */
export function PollFields(props: PollFieldsProps): JSX.Element {
  const { values, errors, set } = props.lesson;
  return (
    <S.Steps>
      <TextField
        id={QUESTION_ID}
        label={C.question}
        placeholder={C.questionExample}
        maxLength={MAX_POLL_QUESTION_LENGTH}
        value={values.question}
        error={errors.question}
        onChange={(event) => set({ question: event.target.value })}
      />
      <AnswerList {...props} />
      <Settings {...props} />
      <S.Two>
        <TextField
          id={fieldId('title')}
          label={ADD_COPY.name}
          placeholder={C.nameExample}
          maxLength={MAX_TITLE_LENGTH}
          value={values.title}
          error={errors.title}
          onChange={(event) => set({ title: event.target.value })}
        />
        {props.into}
      </S.Two>
    </S.Steps>
  );
}
