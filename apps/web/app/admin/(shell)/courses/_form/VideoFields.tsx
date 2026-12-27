'use client';

import { TextField } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { FieldErrors, FormValues } from './course-form';
import { FORM_COPY as C } from './form-copy';
import * as S from './styles';
import { fieldId } from './useCourseForm';

export interface VideoFieldsProps {
  values: FormValues;
  errors: FieldErrors;
  set: (change: Partial<FormValues>) => void;
  disabled: boolean;
}

/** How long a video is, which nobody but the author can tell of an address. */
export function LengthFields({ values, errors, set, disabled }: VideoFieldsProps): JSX.Element {
  return (
    <S.Length aria-describedby="course-length-hint">
      <S.Legend>{C.length}</S.Legend>
      <S.Pair>
        <TextField
          id={fieldId('length')}
          label={C.minutes}
          inputMode="numeric"
          value={values.minutes}
          error={errors.length}
          disabled={disabled}
          onChange={(event) => set({ minutes: event.target.value })}
        />
        <TextField
          label={C.seconds}
          inputMode="numeric"
          value={values.seconds}
          aria-invalid={errors.length ? true : undefined}
          disabled={disabled}
          onChange={(event) => set({ seconds: event.target.value })}
        />
      </S.Pair>
      <S.Hint id="course-length-hint">{C.lengthHint}</S.Hint>
    </S.Length>
  );
}

/** How much of a video has to be watched. */
export function PercentField({ values, errors, set, disabled }: VideoFieldsProps): JSX.Element {
  return (
    <TextField
      id={fieldId('percent')}
      label={C.percent}
      hint={C.percentHint}
      inputMode="numeric"
      value={values.percent}
      error={errors.percent}
      disabled={disabled}
      onChange={(event) => set({ percent: event.target.value })}
    />
  );
}
