'use client';

import {
  MAX_CATEGORY_LENGTH,
  MAX_EXPLANATION_LENGTH,
  MAX_QUESTION_TEXT,
  QUESTION_KINDS,
  QuestionKind,
} from '@open-lms/contracts';
import { Button, Dialog, Notice, Select, TextField } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { inUseAs } from '../_category/same-category';
import { Form, Lines } from '../_form/styles';
import { AnswerFields } from './AnswerFields';
import { FORM_COPY as C, KIND_LABEL } from './copy';
import { useQuestionForm, type Opened, type QuestionForm } from './useQuestionForm';

const KINDS = QUESTION_KINDS.map((value) => ({ value, label: KIND_LABEL[value] }));

interface FieldsProps {
  form: QuestionForm;
  categories: readonly string[];
}

/** One of the categories in use is offered as it is typed, and keeps its spelling. */
function CategoryField({ form, categories }: FieldsProps): JSX.Element {
  const { draft, edit, saving } = form;
  const list = useId();
  return (
    <>
      <TextField
        label={C.category}
        hint={C.categoryHint}
        placeholder={C.categoryExample}
        maxLength={MAX_CATEGORY_LENGTH}
        autoComplete="off"
        list={list}
        value={draft.category}
        disabled={saving}
        onBlur={() => edit({ category: inUseAs(categories, draft.category) ?? draft.category })}
        onChange={(event) => edit({ category: event.target.value })}
      />
      <datalist id={list}>
        {categories.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}

function Fields({ form, categories }: FieldsProps): JSX.Element {
  const { draft, edit, errors, saving } = form;
  return (
    <>
      <Select
        label={C.kind}
        options={KINDS}
        value={draft.kind}
        disabled={saving}
        onChange={(value) => edit({ kind: QuestionKind.parse(value) })}
      />
      <Lines
        label={C.text}
        placeholder={C.textExample}
        rows={2}
        maxLength={MAX_QUESTION_TEXT}
        value={draft.text}
        error={errors.text}
        disabled={saving}
        onChange={(event) => edit({ text: event.target.value })}
      />
      <AnswerFields form={form} />
      <Lines
        label={C.explanation}
        hint={C.explanationHint}
        placeholder={C.explanationExample}
        rows={2}
        maxLength={MAX_EXPLANATION_LENGTH}
        value={draft.explanation}
        disabled={saving}
        onChange={(event) => edit({ explanation: event.target.value })}
      />
      <CategoryField form={form} categories={categories} />
    </>
  );
}

export interface QuestionDialogProps {
  opened: Opened;
  categories: readonly string[];
  onSaved: (said: string) => void;
  close: () => void;
}

/** Writes a new question, or changes one. It is there for as long as it is open. */
export function QuestionDialog(props: QuestionDialogProps): JSX.Element {
  const { opened, categories, onSaved, close } = props;
  const id = useId();
  const form = useQuestionForm(opened, onSaved);
  const { saving, wrong } = form;
  return (
    <Dialog
      open
      size="form"
      title={form.isEdit ? C.editTitle : C.newTitle}
      busy={saving}
      onClose={close}
      actions={
        <>
          <Button variant="tertiary" disabled={saving} onClick={close}>
            {C.cancel}
          </Button>
          <Button type="submit" form={id} loading={saving} busyLabel={C.saving}>
            {C.save}
          </Button>
        </>
      }
    >
      <Form id={id} data-in-dialog noValidate onSubmit={(event) => void form.submit(event)}>
        <Fields form={form} categories={categories} />
        {wrong === null ? null : (
          <div role="alert">
            <Notice tone="warning">{wrong}</Notice>
          </div>
        )}
      </Form>
    </Dialog>
  );
}
