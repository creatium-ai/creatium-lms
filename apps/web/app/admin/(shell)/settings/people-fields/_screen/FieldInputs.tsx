import { OWN_FIELD_LIMITS, type OwnField, type OwnFieldKind } from '@open-lms/contracts';
import { Notice, Switch, TextField, ToggleGroup } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import { RENAMING, UNIQUE_NOW } from '../_copy/change';
import * as C from '../_copy/form';
import { ChoiceInputs } from './ChoiceInputs';
import * as S from './styles';
import type { Draft } from './useDraft';

function Kind({ form }: { form: Draft }): JSX.Element {
  const hint = useId();
  const { kind } = form.draft;
  return (
    <S.Group>
      <S.GroupName>{C.KIND}</S.GroupName>
      <ToggleGroup
        aria-label={C.KIND}
        aria-describedby={hint}
        options={C.KINDS}
        value={kind}
        onChange={(value) => form.setKind(value as OwnFieldKind)}
      />
      <S.Soft id={hint}>{C.KIND_HINTS[kind]}</S.Soft>
    </S.Group>
  );
}

interface FieldInputsProps {
  form: Draft;
  /** The field to change; null for a new one. Its kind stays, and it can only stop being unique. */
  field: OwnField | null;
}

/** For text only. Once it is off it stays off, so a field without it is not offered it. */
function Unique({ form: { draft, set }, field }: FieldInputsProps): JSX.Element | null {
  return draft.kind === 'text' && field?.isUnique !== false ? (
    <Switch
      label={C.UNIQUE.label}
      description={field ? UNIQUE_NOW : C.UNIQUE.description}
      checked={draft.isUnique}
      onChange={(isUnique) => set({ isUnique })}
    />
  ) : null;
}

/** What there is to say about a field. */
export function FieldInputs({ form, field }: FieldInputsProps): JSX.Element {
  const { draft, errors, problem, set } = form;
  return (
    <>
      <TextField
        data-field-name
        label={C.NAME}
        value={draft.name}
        maxLength={OWN_FIELD_LIMITS.name}
        autoComplete="off"
        error={errors.name}
        onChange={(event) => set({ name: event.target.value })}
      />
      {field ? null : <Kind form={form} />}
      {draft.kind === 'choice' ? (
        <ChoiceInputs
          form={form.choices}
          errors={errors.choices}
          hint={field ? RENAMING : undefined}
        />
      ) : null}
      <Unique form={form} field={field} />
      <Switch
        {...C.MANAGERS_SEE}
        checked={draft.managersSee}
        onChange={(managersSee) => set({ managersSee })}
      />
      {problem ? (
        <Notice tone="warning" role="alert">
          {problem}
        </Notice>
      ) : null}
    </>
  );
}
