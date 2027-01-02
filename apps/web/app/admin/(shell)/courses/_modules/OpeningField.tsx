'use client';

import { MAX_OPENS_AFTER_DAYS } from '@open-lms/contracts';
import { Select, TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ConditionFields } from './ConditionFields';
import {
  isDateWrong,
  isWhenWrong,
  OPENING_COPY as C,
  type OpeningValues,
  type Way,
  WAYS,
} from './opening';
import { PeopleFields } from './PeopleFields';

export const OPENING_ID = 'lesson-opening';

export interface OpeningFieldProps {
  values: OpeningValues;
  error?: string;
  onChange: (values: OpeningValues) => void;
}

const timeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

function DateField({
  values,
  error,
  id,
  onChange,
}: OpeningFieldProps & { id?: string }): JSX.Element | null {
  if (values.way === 'start') {
    return null;
  }
  return values.way === 'day' ? (
    <TextField
      id={id}
      type="datetime-local"
      label={C.day}
      hint={`Your time zone (${timeZone()}).`}
      value={values.local}
      error={error}
      onChange={(event) => onChange({ ...values, local: event.target.value })}
    />
  ) : (
    <TextField
      id={id}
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

/**
 * When learners can open a lesson or a module: from the start, on a day, or some days in, and what
 * they do first, and for whom it is. An error is about the date, or else about the first of those
 * that is not right.
 */
export function OpeningField(props: OpeningFieldProps): JSX.Element {
  const { values, error, onChange } = props;
  const isDate = isDateWrong(values);
  const isChecked = error !== undefined && !isDate;
  return (
    <>
      <Select
        label={C.label}
        options={WAYS}
        value={values.way}
        onChange={(way) => onChange({ ...values, way: way as Way })}
      />
      <DateField
        {...props}
        id={isDate ? OPENING_ID : undefined}
        error={isDate ? error : undefined}
      />
      <ConditionFields
        values={values.when}
        isChecked={isChecked}
        wrongId={isDate ? undefined : OPENING_ID}
        onChange={(when) => onChange({ ...values, when })}
      />
      <PeopleFields
        values={values.people}
        isChecked={isChecked}
        wrongId={isDate || isWhenWrong(values) ? undefined : OPENING_ID}
        onChange={(people) => onChange({ ...values, people })}
      />
    </>
  );
}
