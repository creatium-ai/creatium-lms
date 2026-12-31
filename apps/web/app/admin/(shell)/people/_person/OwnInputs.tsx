import { OWN_VALUE_LIMITS, type OwnField } from '@open-lms/contracts';
import { SearchSelect, Select, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ownKey } from '../_actions/fields';
import * as S from './styles';
import type { EditForm } from './useEditForm';

const NONE = { value: '', label: 'None' };
/** From here on a list is easier to search than to read. */
const MANY = 12;

const names = new Intl.ListFormat('en-US', { type: 'conjunction' });

/** Who else sees what is typed here. */
export function whoSees(fields: readonly OwnField[]): string {
  const opened = fields.filter(({ managersSee }) => managersSee);
  const these = fields.length === 1 ? 'this field' : 'these fields';
  if (opened.length === 0) {
    return `Only admins see ${these}.`;
  }
  return opened.length === fields.length
    ? `Managers and auditors can also see ${these}.`
    : `Managers and auditors can also see ${names.format(opened.map(({ name }) => name))}. Only admins see the rest.`;
}

interface InputProps {
  field: OwnField;
  form: EditForm;
}

function Choice({ field, form }: InputProps): JSX.Element {
  const key = ownKey(field.id);
  const options = [NONE, ...field.options.map(({ id, name }) => ({ value: id, label: name }))];
  const List = options.length > MANY ? SearchSelect : Select;
  return (
    <List
      id={form.idOf(key)}
      label={field.name}
      options={options}
      value={form.values[key] ?? ''}
      error={form.errors[key]}
      onChange={(value) => form.set(key, value)}
    />
  );
}

function Typed({ field: { id, name, kind }, form }: InputProps): JSX.Element {
  const key = ownKey(id);
  return (
    <TextField
      id={form.idOf(key)}
      label={name}
      type={kind === 'date' ? 'date' : 'text'}
      inputMode={kind === 'number' ? 'decimal' : undefined}
      maxLength={kind === 'text' ? OWN_VALUE_LIMITS.text : undefined}
      autoComplete="off"
      value={form.values[key] ?? ''}
      error={form.errors[key]}
      onChange={(event) => form.set(key, event.target.value)}
    />
  );
}

/** The company's own fields in the form of a person, in its order. */
export function OwnInputs({ form }: { form: EditForm }): JSX.Element | null {
  const { fields } = form;
  if (fields.length === 0) {
    return null;
  }
  return (
    <>
      <S.Small>{whoSees(fields)}</S.Small>
      <S.Pairs>
        {fields.map((field) => {
          const Input = field.kind === 'choice' ? Choice : Typed;
          return <Input key={field.id} field={field} form={form} />;
        })}
      </S.Pairs>
    </>
  );
}
