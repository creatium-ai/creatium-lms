'use client';

import { MAX_SURVEY_QUESTION_LENGTH, SurveyQuestionKind } from '@open-lms/contracts';
import { ConfirmDialog, IconButton, Select, TextField, TrashIcon } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { Lines } from '../_form/styles';
import { FEEDBACK_COPY as C, KIND_COPY, numbered, REMOVE_COPY } from './copy';
import { canRemove, type DraftQuestion } from './draft';
import * as S from './styles';
import { fieldId, type Feedback } from './useFeedback';

const KINDS = SurveyQuestionKind.options.map((kind) => ({ value: kind, label: KIND_COPY[kind] }));

export interface QuestionFieldsProps {
  question: DraftQuestion;
  index: number;
  feedback: Feedback;
}

/** Taken out at once, unless there are answers that would go with it. */
function Remove({ question, index, feedback }: QuestionFieldsProps): JSX.Element {
  const [asking, setAsking] = useState(false);
  const answered =
    feedback.survey.results.find((one) => one.questionId === question.saved?.id)?.answered ?? 0;
  const remove = () => feedback.remove(question.key);
  return (
    <>
      <IconButton
        size="md"
        disabled={feedback.saving}
        aria-label={`Remove ${numbered(index).toLowerCase()}`}
        onClick={answered > 0 ? () => setAsking(true) : remove}
      >
        <TrashIcon />
      </IconButton>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={remove}
        title={REMOVE_COPY.title}
        message={REMOVE_COPY.body(answered)}
        confirmLabel={REMOVE_COPY.confirm}
        tone="danger"
      />
    </>
  );
}

/** What there is to choose from, one on each line. */
function Options({ question, feedback }: Omit<QuestionFieldsProps, 'index'>): JSX.Element {
  const { key, options } = question;
  return (
    <div data-whole>
      <Lines
        id={fieldId(key, 'options')}
        label={C.options}
        hint={C.optionsHint}
        placeholder={C.optionsExample}
        rows={3}
        disabled={feedback.saving}
        value={options}
        error={feedback.errors[key]?.options}
        onChange={(event) => feedback.edit(key, { options: event.target.value })}
      />
    </div>
  );
}

/** One question: its words, and how it is answered. A saved one keeps its kind, for its answers. */
export function QuestionFields(props: QuestionFieldsProps): JSX.Element {
  const { question, index, feedback } = props;
  const { key, kind, text, saved } = question;
  const errors = feedback.errors[key] ?? {};
  return (
    <S.Question role="group" aria-label={numbered(index)}>
      <S.Pair>
        <TextField
          id={fieldId(key, 'text')}
          label={numbered(index)}
          placeholder={C.questionExample}
          maxLength={MAX_SURVEY_QUESTION_LENGTH}
          value={text}
          disabled={feedback.saving}
          error={errors.text}
          onChange={(event) => feedback.edit(key, { text: event.target.value })}
        />
        <Select
          label={C.kind}
          options={KINDS}
          value={kind}
          disabled={feedback.saving}
          readOnly={saved !== undefined}
          onChange={(value) => feedback.edit(key, { kind: SurveyQuestionKind.parse(value) })}
        />
      </S.Pair>
      {canRemove(feedback.draft) ? <Remove {...props} /> : null}
      {kind === 'choice' ? <Options question={question} feedback={feedback} /> : null}
    </S.Question>
  );
}
