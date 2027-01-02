'use client';

import {
  MAX_LONG_ANSWER,
  MAX_SHORT_ANSWER,
  shownFields,
  type EntryField,
} from '@open-lms/contracts';
import { Button, Notice, Select, TextArea, TextField } from '@open-lms/maker-ui';
import { useEffect, useRef, type FormEvent, type JSX } from 'react';
import { COLLECTION_COPY as C, EXAMPLE, TROUBLE, WRONG } from './copy';
import * as S from './styles';
import { useEntryForm, type EntryFormAsked, type EntryFormState } from './use-entry-form';

const MAX_ADDRESS = 2048;
const MAX_NUMBER = 27;

interface FieldProps {
  field: EntryField;
  form: EntryFormState;
}

/** What each kind of field that is one line asks of the keyboard. */
const ONE_LINE = {
  short_text: { maxLength: MAX_SHORT_ANSWER },
  number: { inputMode: 'decimal', maxLength: MAX_NUMBER },
  date: { type: 'date' },
  link: { type: 'url', maxLength: MAX_ADDRESS },
} as const;

/** What every kind of field is drawn with. */
function sharedOf({ field: { id, label, type, required }, form }: FieldProps) {
  return {
    label: (
      <S.Prompt>
        {label}
        {required ? null : ` (${C.optional})`}
      </S.Prompt>
    ),
    placeholder: EXAMPLE[type],
    value: form.values[id] ?? '',
    disabled: form.isSending,
    error: form.wrong.includes(id) ? WRONG[type] : undefined,
  };
}

function Choice({ field, form }: FieldProps): JSX.Element {
  const shared = sharedOf({ field, form });
  const choices = (field.options ?? []).map((value) => ({ value, label: value }));
  return (
    <Select
      {...shared}
      value={shared.value || null}
      options={field.required ? choices : [{ value: '', label: C.choose }, ...choices]}
      onChange={(value) => form.change(field.id, value)}
    />
  );
}

function Field({ field, form }: FieldProps): JSX.Element {
  const { id, type } = field;
  if (type === 'choice') {
    return <Choice field={field} form={form} />;
  }
  const shared = sharedOf({ field, form });
  return type === 'long_text' ? (
    <TextArea
      {...shared}
      rows={4}
      maxLength={MAX_LONG_ANSWER}
      onChange={(event) => form.change(id, event.target.value)}
    />
  ) : (
    <TextField
      {...shared}
      {...ONE_LINE[type]}
      autoComplete="off"
      onChange={(event) => form.change(id, event.target.value)}
    />
  );
}

/** The fields of the collection, for a new entry or for one that is changed. */
export function EntryForm(props: EntryFormAsked & { onCancel: () => void }): JSX.Element {
  const { fields, entry, onCancel } = props;
  const form = useEntryForm(props);
  const title = useRef<HTMLHeadingElement>(null);
  // The button that was pressed has gone: the form takes the focus.
  useEffect(() => title.current?.focus(), []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void form.send();
  };
  return (
    <S.Form noValidate onSubmit={submit}>
      <S.Title ref={title} tabIndex={-1}>
        {entry ? C.changeTitle : C.addTitle}
      </S.Title>
      {shownFields(fields).map((field) => (
        <Field key={field.id} field={field} form={form} />
      ))}
      <div role="alert">
        {form.trouble ? <Notice tone="warning">{TROUBLE[form.trouble]}</Notice> : null}
      </div>
      <S.Buttons>
        <Button type="submit" loading={form.isSending} busyLabel={C.saving}>
          {C.save}
        </Button>
        <Button variant="secondary" disabled={form.isSending} onClick={onCancel}>
          {C.cancel}
        </Button>
      </S.Buttons>
    </S.Form>
  );
}
