'use client';

import { EntryFieldType, MAX_ENTRY_FIELDS, MAX_FIELD_LABEL } from '@open-lms/contracts';
import {
  ArrowUpIcon,
  Button,
  Checkbox,
  IconButton,
  Select,
  TextField,
  TrashIcon,
} from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Lines } from '../_form/styles';
import { COLLECTION_COPY as C, numbered, TYPE_LABEL } from './collection-copy';
import {
  movedUp,
  newField,
  shownOf,
  without,
  withBack,
  type DraftField,
} from './collection-lesson';
import * as S from './styles';
import { collectionField, type CollectionForm } from './useCollection';

const TYPES = EntryFieldType.options.map((type) => ({ value: type, label: TYPE_LABEL[type] }));

interface FieldProps {
  field: DraftField;
  index: number;
  /** A form needs one field, so the last one stays. */
  isOnly: boolean;
  form: CollectionForm;
}

/** Whether it has to be filled in, and the ways to move it or take it out. */
function Foot({ field, index, isOnly, form }: FieldProps): JSX.Element {
  const { id, required } = field;
  const name = numbered(index).toLowerCase();
  return (
    <S.Row>
      <Checkbox
        label={C.required}
        checked={required}
        onChange={(isOn) => form.setField(id, { required: isOn })}
      />
      {index > 0 ? (
        <IconButton
          size="md"
          aria-label={`Move ${name} up`}
          onClick={() => form.setFields((fields) => movedUp(fields, id))}
        >
          <ArrowUpIcon />
        </IconButton>
      ) : null}
      {isOnly ? null : (
        <IconButton
          size="md"
          aria-label={`Remove ${name}`}
          onClick={() => form.setFields((fields) => without(fields, id))}
        >
          <TrashIcon />
        </IconButton>
      )}
    </S.Row>
  );
}

function Field(props: FieldProps): JSX.Element {
  const { field, index, form } = props;
  const { id, label, type, options } = field;
  const errors = form.errors.fields[id] ?? {};
  return (
    <S.Field role="group" aria-label={numbered(index)}>
      <S.Pair>
        <TextField
          id={collectionField('label', id)}
          label={numbered(index)}
          placeholder={C.fieldExample}
          maxLength={MAX_FIELD_LABEL}
          value={label}
          error={errors.label}
          onChange={(event) => form.setField(id, { label: event.target.value })}
        />
        <Select
          label={C.type}
          options={TYPES}
          value={type}
          onChange={(value) => form.setField(id, { type: EntryFieldType.parse(value) })}
        />
      </S.Pair>
      {type === 'choice' ? (
        <Lines
          id={collectionField('options', id)}
          label={C.options}
          hint={C.optionsHint}
          placeholder={C.optionsExample}
          rows={3}
          value={options}
          error={errors.options}
          onChange={(event) => form.setField(id, { options: event.target.value })}
        />
      ) : null}
      <Foot {...props} />
    </S.Field>
  );
}

/** What was taken out of the form. Its answers are still there, so it can come back. */
function Removed({ form, isFull }: { form: CollectionForm; isFull: boolean }): JSX.Element | null {
  const removed = form.values.fields.filter(({ isRemoved }) => isRemoved);
  return removed.length === 0 ? null : (
    <S.Field role="group" aria-label={C.removed}>
      <S.Heading>{C.removed}</S.Heading>
      <S.Note role="status">{C.removedNote}</S.Note>
      {removed.map(({ id, label }) => (
        <S.Row key={id}>
          <span>{label}</span>
          <Button
            size="sm"
            variant="secondary"
            disabled={isFull}
            aria-label={`${C.bringBack}: ${label}`}
            onClick={() => form.setFields((fields) => withBack(fields, id))}
          >
            {C.bringBack}
          </Button>
        </S.Row>
      ))}
    </S.Field>
  );
}

/** The small form that people fill in for each entry. */
export function FormFields({ form }: { form: CollectionForm }): JSX.Element {
  const shown = shownOf(form.values.fields);
  const isFull = shown.length >= MAX_ENTRY_FIELDS;
  return (
    <>
      <S.Heading>{C.form}</S.Heading>
      {shown.map((field, index) => (
        <Field key={field.id} field={field} index={index} isOnly={shown.length === 1} form={form} />
      ))}
      {isFull ? (
        <S.Note>{C.full}</S.Note>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => form.setFields((fields) => [...fields, newField()])}
        >
          {C.addField}
        </Button>
      )}
      <Removed form={form} isFull={isFull} />
    </>
  );
}
