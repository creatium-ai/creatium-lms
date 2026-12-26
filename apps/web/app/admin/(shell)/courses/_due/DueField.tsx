'use client';

import { MAX_DUE_DAYS } from '@open-lms/contracts';
import { Checkbox, TextField, ToggleGroup } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { DUE_COPY as C } from './due-copy';
import type { DueDraft } from './model';
import * as S from './styles';
import type { DueForm } from './useDue';

const KINDS = [
  { value: 'fixed', label: C.fixed },
  { value: 'relative', label: C.relative },
];

export interface DueFieldProps {
  due: Pick<DueForm, 'draft' | 'wrong' | 'change'>;
  disabled?: boolean;
  /** Days make sense for a group or team, whose people come at different times. */
  withDays?: boolean;
  /** Says why, instead of the usual words for a date that cannot be saved. */
  error?: string;
}

function When({ due, disabled, error }: DueFieldProps): JSX.Element {
  const { draft, wrong, change: onChange } = due;
  return draft.kind === 'fixed' ? (
    <TextField
      type="date"
      label={C.date}
      value={draft.date}
      disabled={disabled}
      error={error ?? (wrong ? C.dateWrong : undefined)}
      onChange={(event) => onChange({ ...draft, date: event.target.value })}
    />
  ) : (
    <TextField
      inputMode="numeric"
      label={C.days}
      value={draft.days}
      maxLength={String(MAX_DUE_DAYS).length}
      autoComplete="off"
      disabled={disabled}
      error={wrong ? C.daysWrong : undefined}
      onChange={(event) => onChange({ ...draft, days: event.target.value })}
    />
  );
}

/** An optional due date: one checkbox until it is wanted. */
export function DueField(props: DueFieldProps): JSX.Element {
  const { due, disabled, withDays = false } = props;
  const { draft, change: onChange } = due;
  return (
    <S.Field>
      <Checkbox
        label={C.set}
        checked={draft.on}
        disabled={disabled}
        onChange={(on) => onChange({ ...draft, on })}
      />
      {draft.on && withDays ? (
        <ToggleGroup
          aria-label={C.how}
          options={KINDS}
          value={draft.kind}
          onChange={(kind) => onChange({ ...draft, kind: kind as DueDraft['kind'] })}
        />
      ) : null}
      {draft.on ? <When {...props} /> : null}
    </S.Field>
  );
}
