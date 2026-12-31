import { OWN_FIELD_LIMITS, type OwnFieldKind } from '@open-lms/contracts';
import { Notice, Switch, TextField, ToggleGroup } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import * as C from '../_copy/form';
import { ChoiceInputs } from './ChoiceInputs';
import * as S from './styles';
import type { FieldForm } from './useFieldForm';

function Kind({ form }: { form: FieldForm }): JSX.Element {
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

/** What there is to say about a field. */
export function FieldInputs({ form }: { form: FieldForm }): JSX.Element {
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
      <Kind form={form} />
      {draft.kind === 'choice' ? (
        <ChoiceInputs form={form.choices} errors={errors.choices} />
      ) : null}
      {draft.kind === 'text' ? (
        <Switch {...C.UNIQUE} checked={draft.isUnique} onChange={(isUnique) => set({ isUnique })} />
      ) : null}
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
