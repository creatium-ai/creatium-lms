'use client';

import { MAX_OPENS_AFTER_DAYS } from '@open-lms/contracts';
import { Select, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { OPENING_COPY as C, type OpeningValues, type Way, WAYS } from './opening';

export const OPENING_ID = 'lesson-opening';

export interface OpeningFieldProps {
  values: OpeningValues;
  error?: string;
  onChange: (values: OpeningValues) => void;
}

const timeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

function When({ values, error, onChange }: OpeningFieldProps): JSX.Element | null {
  if (values.way === 'start') {
    return null;
  }
  return values.way === 'day' ? (
    <TextField
      id={OPENING_ID}
      type="datetime-local"
      label={C.day}
      hint={`Your time zone (${timeZone()}).`}
      value={values.local}
      error={error}
      onChange={(event) => onChange({ ...values, local: event.target.value })}
    />
  ) : (
    <TextField
      id={OPENING_ID}
      inputMode="numeric"
      label={C.days}
      placeholder={C.daysExample}
      hint={C.daysHint}
      maxLength={String(MAX_OPENS_AFTER_DAYS).length}
      autoComplete="off"
      value={values.days}
      error={error}
      onChange={(event) => onChange({ ...values, days: event.target.value })}
    />
  );
}

/** When learners can open a lesson or a module: from the start, on a day, or some days in. */
export function OpeningField(props: OpeningFieldProps): JSX.Element {
  const { values, onChange } = props;
  return (
    <>
      <Select
        label={C.label}
        options={WAYS}
        value={values.way}
        onChange={(way) => onChange({ ...values, way: way as Way })}
      />
      <When {...props} />
    </>
  );
}
