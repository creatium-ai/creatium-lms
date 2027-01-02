'use client';

import { MAX_QUESTION_OPTION_LENGTH, MAX_QUESTION_OPTIONS } from '@open-lms/contracts';
import { Button, Checkbox, IconButton, RadioGroup, TextField, TrashIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Hint, Legend, Lines } from '../_form/styles';
import { answerLabel, FORM_COPY as C, removeLabel, rightLabel } from './copy';
import { newOption, ticked, type DraftOption } from './draft';
import * as S from './styles';
import type { QuestionForm } from './useQuestionForm';

const TRUTHS = [
  { value: 'true', label: C.yes },
  { value: 'false', label: C.no },
];
/** With two answers there is nothing to take out. */
const FEWEST = 2;

interface RowProps {
  form: QuestionForm;
  option: DraftOption;
  index: number;
}

/** One answer: whether it is right, and its words. */
function OptionRow({ form, option, index }: RowProps): JSX.Element {
  const { draft, edit, setDraft, saving } = form;
  const { options } = draft;
  const write = (text: string) =>
    edit({ options: options.map((one) => (one.key === option.key ? { ...one, text } : one)) });
  return (
    <S.OptionRow>
      <Checkbox
        aria-label={rightLabel(index)}
        checked={option.right}
        disabled={saving}
        onChange={(right) => setDraft((now) => ticked(now, option.key, right))}
      />
      <S.Grow>
        <TextField
          aria-label={answerLabel(index)}
          placeholder={answerLabel(index)}
          maxLength={MAX_QUESTION_OPTION_LENGTH}
          value={option.text}
          disabled={saving}
          onChange={(event) => write(event.target.value)}
        />
      </S.Grow>
      {options.length > FEWEST ? (
        <IconButton
          size="md"
          aria-label={removeLabel(index)}
          disabled={saving}
          onClick={() => edit({ options: options.filter((one) => one.key !== option.key) })}
        >
          <TrashIcon />
        </IconButton>
      ) : null}
    </S.OptionRow>
  );
}

function Options({ form }: { form: QuestionForm }): JSX.Element {
  const { draft, edit, errors, saving } = form;
  const { options, kind } = draft;
  return (
    <S.Options>
      <Legend>{C.answers}</Legend>
      <Hint>{kind === 'single' ? C.tickOne : C.tickSeveral}</Hint>
      {options.map((option, index) => (
        <OptionRow key={option.key} form={form} option={option} index={index} />
      ))}
      {errors.options ? <S.Problem role="alert">{errors.options}</S.Problem> : null}
      {options.length < MAX_QUESTION_OPTIONS ? (
        <S.Add>
          <Button
            size="sm"
            variant="secondary"
            disabled={saving}
            onClick={() => edit({ options: [...options, newOption()] })}
          >
            {C.addAnswer}
          </Button>
        </S.Add>
      ) : null}
    </S.Options>
  );
}

/** What is right, asked for in the way this kind of question is answered. */
export function AnswerFields({ form }: { form: QuestionForm }): JSX.Element {
  const { draft, edit, errors, saving } = form;
  if (draft.kind === 'text') {
    return (
      <Lines
        label={C.accepted}
        hint={C.acceptedHint}
        placeholder={C.acceptedExample}
        rows={3}
        value={draft.accepted}
        error={errors.accepted}
        disabled={saving}
        onChange={(event) => edit({ accepted: event.target.value })}
      />
    );
  }
  return draft.kind === 'true_false' ? (
    <RadioGroup
      label={C.truth}
      orientation="horizontal"
      options={TRUTHS}
      value={draft.truth === null ? '' : String(draft.truth)}
      error={errors.options}
      disabled={saving}
      onChange={(value) => edit({ truth: value === 'true' })}
    />
  ) : (
    <Options form={form} />
  );
}
