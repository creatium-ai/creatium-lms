import {
  MAX_REVIEW_QUESTION_LENGTH,
  MAX_REVIEW_QUESTIONS,
  MAX_REVIEWS_EACH,
  ReviewAnswerKind,
} from '@open-lms/contracts';
import { Button, IconButton, RadioGroup, Select, TextField, TrashIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ANSWER_LABEL, ASSIGNMENT_COPY as C } from './assignment-copy';
import {
  canTakeOut,
  withQuestion,
  type PeerQuestion,
  type PeerValues,
  type QuestionErrors,
} from './peer-lesson';
import * as S from './styles';
import { questionId } from './useAssignment';

const TRAINER = 'trainer';
const LEARNERS = 'learners';
const WHO = [
  { value: TRAINER, label: C.trainer },
  { value: LEARNERS, label: C.learners },
];
const KINDS = ReviewAnswerKind.options.map((value) => ({ value, label: ANSWER_LABEL[value] }));
const COUNTS = Array.from({ length: MAX_REVIEWS_EACH }, (_, index) => ({
  value: String(index + 1),
  label: String(index + 1),
}));

interface PeerFieldsProps {
  peers: PeerValues;
  errors: QuestionErrors | undefined;
  /** Work was given out, so this stays as it is. */
  isFixed: boolean;
  set: (change: Partial<PeerValues>) => void;
}

interface QuestionProps extends PeerFieldsProps {
  question: PeerQuestion;
  place: number;
}

function Question(props: QuestionProps): JSX.Element {
  const { peers, errors, isFixed, set, place } = props;
  const { id, text, answer } = props.question;
  const change = (next: Partial<PeerQuestion>) =>
    set({ questions: peers.questions.map((one) => (one.id === id ? { ...one, ...next } : one)) });
  return (
    <S.Question>
      <TextField
        id={questionId(id)}
        aria-label={C.question(place)}
        placeholder={C.questionExample}
        maxLength={MAX_REVIEW_QUESTION_LENGTH}
        value={text}
        disabled={isFixed}
        error={errors?.[id]}
        onChange={(event) => change({ text: event.target.value })}
      />
      <Select
        aria-label={C.kind(place)}
        options={KINDS}
        value={answer}
        disabled={isFixed}
        onChange={(value) => change({ answer: ReviewAnswerKind.parse(value) })}
      />
      {!isFixed && canTakeOut(peers.questions) ? (
        <IconButton
          size="md"
          aria-label={C.remove(place)}
          onClick={() => set({ questions: peers.questions.filter((one) => one.id !== id) })}
        >
          <TrashIcon />
        </IconButton>
      ) : null}
    </S.Question>
  );
}

const Questions = (props: PeerFieldsProps): JSX.Element => (
  <S.Ways>
    <legend>{C.questions}</legend>
    {props.peers.questions.map((question, index) => (
      <Question key={question.id} {...props} question={question} place={index + 1} />
    ))}
    {!props.isFixed && props.peers.questions.length < MAX_REVIEW_QUESTIONS ? (
      <div>
        <Button
          variant="tertiary"
          onClick={() => props.set({ questions: withQuestion(props.peers.questions) })}
        >
          {C.addQuestion}
        </Button>
      </div>
    ) : null}
  </S.Ways>
);

/** Who reviews the work: a trainer, or other learners with questions that the author writes. */
export function PeerFields(props: PeerFieldsProps): JSX.Element {
  const { peers, isFixed, set } = props;
  return (
    <>
      <RadioGroup
        label={C.who}
        orientation="horizontal"
        options={WHO}
        value={peers.byLearners ? LEARNERS : TRAINER}
        disabled={isFixed}
        onChange={(value) => set({ byLearners: value === LEARNERS })}
      />
      {isFixed ? <S.Note>{C.begun}</S.Note> : null}
      {peers.byLearners ? (
        <>
          <Select
            label={C.reviews}
            options={COUNTS}
            value={String(peers.reviews)}
            disabled={isFixed}
            onChange={(value) => set({ reviews: Number(value) })}
          />
          <Questions {...props} />
        </>
      ) : null}
    </>
  );
}
