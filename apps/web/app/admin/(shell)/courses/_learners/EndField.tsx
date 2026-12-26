'use client';

import { Switch, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Field } from '../_due/styles';
import { DATES_COPY as C } from './dates-copy';
import type { EndDraft } from './end-model';

export interface EndFieldProps {
  draft: EndDraft;
  disabled?: boolean;
  /** Why the date cannot be saved. */
  error?: string;
  onChange: (draft: EndDraft) => void;
}

/** When access ends: a switch until it is wanted. */
export function EndField({ draft, disabled, error, onChange }: EndFieldProps): JSX.Element {
  return (
    <Field>
      <Switch
        label={C.ends}
        description={C.endsHint}
        checked={draft.on}
        disabled={disabled}
        onChange={(on) => onChange({ ...draft, on })}
      />
      {draft.on ? (
        <TextField
          type="date"
          label={C.lastDay}
          value={draft.date}
          disabled={disabled}
          error={error}
          onChange={(event) => onChange({ ...draft, date: event.target.value })}
        />
      ) : null}
    </Field>
  );
}
