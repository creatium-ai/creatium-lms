'use client';

import type { JSX } from 'react';
import type { FieldsProps } from './CourseFields';
import { FORM_COPY as C } from './form-copy';
import * as S from './styles';
import { fieldId } from './useCourseForm';

/** What people learn in the course, a line for each. */
export function ObjectivesField({ values, errors, set, disabled }: FieldsProps): JSX.Element {
  return (
    <S.Lines
      id={fieldId('objectives')}
      label={C.objectives}
      hint={C.objectivesHint}
      placeholder={C.objectivesExample}
      rows={3}
      value={values.objectives}
      error={errors.objectives}
      disabled={disabled}
      onChange={(event) => set({ objectives: event.target.value })}
    />
  );
}
